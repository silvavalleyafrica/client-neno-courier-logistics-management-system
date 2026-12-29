# Cargo360 Mobile App Handoff

## Purpose and MVP

Build a staff-facing mobile app for Cargo360, with station operations as the primary workflow. A station agent should be able to sign in with an authorized organization account, see only their assigned station's work, scan waybills as parcels are received or handed over, and record parcel movements with a traceable staff identity and timestamp.

The mobile app must use the same Cargo360 backend and tenant data as the web app. It must not treat a station ID, role, or permission sent by the client as authoritative. The server derives the signed-in user, organization, station assignment, role, and permissions from the authenticated session.

## Proposed app routes and screens

These are client-side navigation routes, not existing server routes.

| Mobile route | Screen and behavior |
| --- | --- |
| `/auth/sign-in` | Organization staff sign-in; show a workspace/organization selector only when the account belongs to more than one organization. |
| `/app/home` | Assigned station, inbound parcels, parcels ready for collection, active dispatches, unread alerts, and quick scan actions. |
| `/app/scan` | Camera barcode/QR scanner with manual waybill entry fallback. After a match, show parcel, route, current status, and allowed actions before committing. |
| `/app/inbound` | Inbound manifest list and parcel receiving/reconciliation flow. Show expected versus scanned waybills and discrepancies. |
| `/app/forwarding` | Origin-station parcels eligible to dispatch, manifest contents, vehicle/driver and destination details, and dispatch confirmation. |
| `/app/collection` | Parcels ready for pickup; verify recipient name and record the collection. |
| `/app/deliveries` | Station delivery assignments and updates, if the user's role and permissions allow them. |
| `/app/notifications` | Shipment arrivals, delays, delivery updates, and operational alerts. |
| `/app/activity` | Current user's recent mobile actions, including scan result, waybill, station, time, and success/failure. |
| `/app/profile` | Staff identity, organization, role, assigned station, app/device details, and sign-out. |
| `/app/me/attendance` | Proposed personal attendance and shift view/actions; requires HR APIs listed below. |
| `/app/me/leave` | Proposed personal leave balance, requests, and request status; requires HR APIs. |
| `/app/me/payroll` | Proposed secure payslip list and detail/download; requires payroll APIs. Never place salary data in shared station screens. |

Suggested primary navigation for station staff: **Home, Scan, Inbound, Forwarding, Profile**. Put notifications, activity, and HR self-service under Profile or a secondary menu. Hide routes and actions the server says the user cannot access.

## Recommended operational workflows

### Receive at a station

1. Authenticate and load the user's organization and assigned station.
2. Scan a waybill or enter it manually.
3. Fetch/resolve the parcel and confirm that it is expected at this station and is in a receivable status.
4. Record the receive action; show the committed status and timestamp.
5. For each physical parcel, send one idempotent scan command and show its committed result before moving it out of the pending list. Do not silently drop failed scans.
6. Refresh the inbound list and notify relevant staff/customer channels through the backend.

### Forward to another station

1. Scan/select only dispatch-ready parcels originating at the signed-in station and routed to the chosen destination.
2. Display the parcel count and waybill list for a final check.
3. Create/dispatch a manifest with the destination and an available vehicle/driver.
4. Show the manifest number and dispatch result; make it available to the destination station.
5. At destination, scan each arriving parcel against the manifest and report missing, unexpected, duplicate, or damaged parcels before confirming receipt.

### Collect at pickup station

1. Scan the waybill and verify that it is at the signed-in destination station and ready for collection.
2. Enter/confirm the recipient name and commit the collection.
3. Show the final status and receipt/confirmation reference.

### Offline and retry behavior

The mobile station scan endpoints accept a UUID `clientActionId` and deduplicate retries for the same station. The app still needs a durable local pending-action queue and conflict-resolution UX. Keep each action pending until the server confirms it; retry with the same ID and exact same payload, and display the server's rejection reason.

## Existing backend contract

Use the deployed Cargo360 API origin as the base URL; keep API and WebSocket traffic on that same origin. Development currently serves the app/API on port `3002`. Existing browser tenant endpoints rely on the session cookie; mobile clients use the mobile Bearer token. JSON endpoints use JSON request/response bodies and return an HTTP error status with an `{ "error": "..." }` body for failures.

| Method and path | Current behavior | Mobile relevance / constraints |
| --- | --- | --- |
| `POST /api/auth/actions` | `{"action":"login","email":"…","password":"…","tenantIdentifier":"<tenant UUID>"}` signs in and sets an HttpOnly session cookie; response includes `redirectTo`. `tenantIdentifier` is optional for an account that can choose a workspace. `{"action":"logout"}` signs out. | Existing browser-oriented cookie login. Native clients use `/api/mobile/v1/auth/*` below. |
| `GET /api/auth/session` | Returns `{ user, bootstrapAvailable, workspaces }`; `user` is null when unauthenticated. User data includes role, tenant, station assignment/scope, and permission map. | Use after authentication to resolve workspace and identity. Do not persist the permission map as a replacement for server authorization. |
| `GET /api/tenant/workspace` | Returns the signed-in user's permission-filtered workspace. Depending on access, data includes stations, shipments and shipment events, manifests, deliveries, notifications, generic module records, inventory stock, vehicles, and finance entries. | Current bootstrap/list endpoint. It returns a broad payload, not a paginated mobile feed; station and role scoping is applied server-side. Avoid caching sensitive staff/finance data on-device. |
| `POST /api/tenant/shipments/bulk` | Body: `{"action":"receive"|"collect","items":[{"waybill":"…","recipientName":"…"}]}`. Maximum 250 unique waybills. `collect` requires a recipient name for every item. `receive` accepts dispatched/inbound parcels and moves them to `At pickup station`; `collect` accepts parcels ready for collection and moves them to `Delivered`. | Existing batch station receive/collection operation. Station-scoped users can only act for their assigned destination station. Response includes `updated` and notification dispatch information. Not a general-purpose scan/forward endpoint. |
| `PATCH /api/tenant/shipments/{waybill}` | Body requires `status`; may include `detail`, `location`, and `destinationStation`. Enforces allowed status transitions and origin/destination station restrictions, and appends a shipment event with the acting user. | Supports authorized individual status changes and origin-side rerouting before destination arrival. A reroute keeps the current status and changes `destinationStation`; it is not itself a scan receipt or transfer manifest. |
| `POST /api/tenant/manifests` | Body: `{"shipmentIds":["<waybill>",...],"destination":"…","vehicle":"…"}`. Creates a manifest and marks its shipments `Dispatched`; shipment list must be dispatch-ready, share a route, and be unassigned to another active manifest. | Current forwarding/dispatch operation. Shipment IDs here are waybill numbers. Station users can dispatch only their station's origin shipments. |
| `PATCH /api/tenant/manifests/{manifestNumber}` | Body: `{"action":"dispatch"|"arrive"|"close","discrepancy":"…"}`. Dispatches a draft; `arrive` receives a dispatched manifest and updates its linked shipments; `close` closes an arrived manifest. | Current manifest lifecycle. `arrive` confirms the entire manifest; it does not provide per-waybill scanned-versus-expected reconciliation. A driver can only confirm arrival for their assigned trip. |
| `POST /api/tenant/deliveries` | Creates/updates an assignment from `{waybill,rider,route,scheduledAt,...}`. | Existing delivery assignment operation; station accounts are limited to the destination station. |
| `PATCH /api/tenant/deliveries/{assignmentId}` | Records delivery progress/outcome. Completing delivery requires `recipientName` and `proofNotes`; other outcomes require notes except `Out for delivery`. | Existing delivery updates, subject to destination station and assignment state. |
| `PATCH /api/tenant/notifications` | Marks eligible current-user/workspace notifications read. | Current operation marks all eligible unread items; it does not mark one notification by ID. |
| `GET /api/tenant/presence` | Returns recently connected devices for authorized organization/station administrators. | Admin/device-monitoring endpoint, not the station agent's activity feed. |
| `GET /api/tracking/{organization}/{waybill}` | Public tracking response for an organization and waybill. | Useful for a sender-facing tracking view; do not use as an authenticated staff action API. |

### Existing request/response notes

- Shipment status values include `Booked`, `Received`, `Processing`, `Sorted`, `Ready for dispatch`, `Dispatched`, `In transit`, `Arrived at destination station`, `Awaiting collection`, `At pickup station`, `Out for delivery`, `Delivered`, `Delivery attempted`, `Delayed`, `On hold`, `Returned`, `Cancelled`, `Lost`, and `Damaged`. The server validates transitions; the app should ask the server rather than hard-code arbitrary transitions.
- `POST /api/tenant/shipments/bulk` is the current station receiving and pickup-collection route. Do not represent its successful HTTP response as a success for every item unless the server confirms all items.
- The mobile API now has station-scoped cursor queues and minimal shipment lookup. Prefer these over downloading `/api/tenant/workspace` for mobile scan resolution.
- The workspace contains operational shipment details and may include customer contact details. Request only what a screen needs in future mobile endpoints and protect on-device data with platform-secure storage.

## Existing WebSocket contract

The app currently uses a native WebSocket at:

`wss://<api-origin>/api/tenant/presence/socket`

In development, use `ws://localhost:3002/api/tenant/presence/socket`. The server authenticates browser upgrades with the existing session cookie and mobile upgrades with the mobile Bearer access token. It derives tenant/station scope from the validated session and rejects unauthenticated or invalid sessions. The browser client also reconnects with exponential backoff. Mobile clients must not send a client-chosen tenant or station as an authorization claim.

### Client messages

After connecting, send metadata:

```json
{
  "type": "metadata",
  "clientKind": "mobile",
  "deviceName": "Station Android",
  "appVersion": "1.0.0"
}
```

The server accepts `clientKind` values `web`, `mobile`, `desktop`, and `other`; `deviceName` is limited to 80 characters and `appVersion` to 40. Send:

```json
{"type":"heartbeat"}
```

The server replies after presence registration:

```json
{"type":"ready","heartbeatSeconds":30}
```

The connection uses WebSocket ping/pong and revalidates the session periodically. Reconnect after disconnect and refresh authenticated state after an auth-related close.

### Events currently published

Each event includes `eventId`, `occurredAt`, and `stationId` (nullable).

```json
{
  "type": "notification.created",
  "eventId": "uuid",
  "occurredAt": "ISO-8601",
  "stationId": "uuid-or-null",
  "notificationType": "arrival",
  "title": "Shipment arrived",
  "detail": "…",
  "waybill": "…"
}
```

`notificationType` is `arrival`, `delay`, or `delivery`.

```json
{
  "type": "payment.updated",
  "eventId": "uuid",
  "occurredAt": "ISO-8601",
  "stationId": "uuid-or-null",
  "paymentKind": "customer",
  "reference": "…",
  "amountKes": 100,
  "status": "…",
  "invoiceReference": "…"
}
```

`paymentKind` is `customer` or `supplier`. Payment events are filtered by role; station-scoped connections receive only matching station events. Current realtime support does **not** publish a typed scan acknowledgement, a dedicated manifest event, or a full shipment-change stream. Treat WebSocket events as prompts to refetch authoritative API data, not as the source of truth.

## Staff access, HR, payroll, and activity

The current platform has organization memberships, tenant roles, per-module permissions, and station assignments. Server authorization is applied to tenant endpoints, including origin/destination station checks. Mobile access should follow those same assignments and permissions; admin invitation and station assignment remain organization-admin tasks.

The web app's module catalogue includes Human Resources, Payroll, and Activity History areas, and employee records can be granted platform access. The mobile app now exposes the signed-in employee's receive/collect scan history, but the current tenant API does **not** expose dedicated self-service endpoints for personal attendance, shifts, leave requests/balances, payslips, or broader HR/workflow activity. The generic module-record API is not a suitable substitute for sensitive personal payroll data.

Recommended employee self-service scope:

- **My profile:** staff identity, department/role, assigned station, emergency contact where policy permits, and employment-document links with access checks.
- **Attendance:** shift roster, clock-in/out, breaks, correction request, and attendance history. If location verification is required, define consent, retention, and permitted precision; do not collect continuous background location by default.
- **Leave:** personal balance, policy, submit/cancel request, approval status, and manager decision where role permits.
- **Payroll:** payroll period list, payslip detail/download, and statement acknowledgement. Restrict each record to its employee owner and authorized payroll staff; never return payslips through broad workspace bootstrap payloads.
- **My activity:** server-created audit records with action, entity/waybill, station, result, timestamp, and device/client action ID. Staff should see their own activity; managers should get a separately authorized station audit view.

## Remaining backend work before a complete mobile release

1. **MFA and device policy:** native password sign-in, short-lived access, rotating refresh, revocation, per-device session listing, and password-reset revocation are implemented. MFA enrollment/recovery and optional organization policy for requiring MFA are not.
2. **Full manifest reconciliation:** current destination scans record only waybills expected in a dispatched manifest. Add explicit unexpected, missing, damaged, and discrepancy reasons, plus origin load scans before treating mobile forwarding as fully reconciled.
3. **Realtime operational events:** mobile Bearer auth works on the current WebSocket, but it publishes the existing `notification.created` and role-filtered `payment.updated` event types only. Add typed scan/manifest events if clients need realtime state pushes; until then, use the HTTP scan response and refetch.
4. **Employee HR/payroll:** create dedicated employee-owned attendance, shift, leave, and payslip data models and APIs. The web module catalogue alone is not data/API support; keep those mobile screens hidden until ownership, approval policy, payroll confidentiality, and audit behavior are implemented.
5. **Push delivery:** add APNs/FCM device registration and server-side push for background delivery. A WebSocket is not a background notification channel.
6. **Authenticated API rate limits:** login uses the existing per-email lockout. Add distributed rate limits and abuse monitoring for authenticated scan and lookup traffic before high-volume production rollout.
7. **Mobile offline UX:** the server deduplicates station scan retries by `clientActionId`; the app still needs a durable secure pending-action queue, serialized refresh, clear pending/success/failure states, and a conflict-resolution UX. Do not claim an offline action succeeded before receiving the server response.

### Mobile API implementation status

The authentication, identity, station queue, waybill lookup, scan, manifest read/scan, and personal mobile activity routes below are implemented in the application. Attendance, leave, payslips, push registration, and pre-departure manifest loading are not implemented yet.

| Route | Purpose / status |
| --- | --- |
| `POST /api/mobile/v1/auth/login` | Implemented. Creates a device session and returns short-lived access and rotating refresh tokens. |
| `POST /api/mobile/v1/auth/refresh` | Implemented. Rotates refresh token and access token; refresh-token reuse revokes the device session. |
| `POST /api/mobile/v1/auth/logout` | Implemented. Revokes the device session using its access token or refresh token. |
| `GET /api/mobile/v1/auth/sessions` | Implemented. Lists the current employee's active mobile sessions without returning credentials. |
| `DELETE /api/mobile/v1/auth/sessions/{sessionId}` | Implemented. Revokes one of the current employee's device sessions. |
| `GET /api/mobile/v1/me` | Implemented. Returns user, organization, station, effective role, capabilities, and current session ID. |
| `GET /api/mobile/v1/stations/{stationId}/queues?kind=inbound|dispatch|collection&cursor=…` | Implemented. Cursor-paginated queue; assigned station is enforced server-side. |
| `GET /api/mobile/v1/shipments/{waybill}` | Implemented. Returns scoped shipment details, a minimal timeline, and status-based allowed actions. |
| `POST /api/mobile/v1/station/scans` | Implemented. Idempotent single-parcel receive/collect scan. |
| `GET /api/mobile/v1/manifests/{manifestNumber}` | Implemented. Returns manifest waybills and destination scan reconciliation summary. |
| `POST /api/mobile/v1/manifests/{manifestNumber}/scans` | Implemented for destination receipt scans only; load-at-origin scanning is not implemented. |
| `GET /api/mobile/v1/me/activity?cursor=…` | Implemented for mobile receive/collect scan activity performed by the signed-in employee. |
| `GET/POST /api/mobile/v1/me/attendance` | Not implemented; there is no attendance data/API model in the current backend. |
| `GET/POST /api/mobile/v1/me/leave-requests` | Not implemented; there is no leave-request data/API model in the current backend. |
| `GET /api/mobile/v1/me/payslips` and `GET /api/mobile/v1/me/payslips/{id}` | Not implemented; do not expose generic module records as a substitute for private payslips. |

## Security and reliability checklist

- Enforce tenant, membership, role, permission, and station scope on the server for every HTTP and WebSocket action.
- Never trust a station ID, user ID, role, allowed action, or shipment status supplied by the device.
- Use TLS in production; protect tokens in Keychain/Android Keystore and redact authentication data from logs/analytics.
- Require confirmation before irreversible collection, delivery, reroute, or manifest actions.
- Make scans auditable: actor, station, waybill, action, server timestamp, device/app version, and idempotency ID.
- Minimize customer PII returned to the device and clear sensitive local cache on sign-out or access revocation.
- Use server responses for status transitions; handle 401/403/404/409 and network failures distinctly.
- Test multiple organizations, unassigned staff, station reassignment, suspended memberships, duplicate scans, offline retries, expired sessions, and role-restricted HR/payroll data.

## Native authentication and connection security (implemented)

- Mobile login is `POST /api/mobile/v1/auth/login`; it requires a specific organization identifier (public UUID or tenant slug), so multiple-workspace accounts select the intended organization at sign-in.
- Password checks reuse the existing account lockout: five failed attempts within the current 15-minute window lock further attempts for that email. Login errors do not reveal whether the email, password, or organization was wrong.
- Access tokens are opaque 256-bit random values, valid for 15 minutes. Refresh tokens are also opaque random values, valid for up to 30 days and single-use. The database stores only SHA-256 token hashes, never raw token values.
- Refresh rotates both tokens in one transaction. Reuse of a previously consumed refresh token revokes that device session and its remaining refresh tokens. The mobile app must serialize refresh calls and replace its stored token pair atomically.
- A successful password reset revokes both browser sessions and all mobile device sessions for that account.
- Device sessions are independent. Staff can inspect and revoke their own sessions. A revoked, expired, disabled-user, suspended-tenant, or suspended-membership session cannot access tenant APIs.
- Tenant APIs and the existing WebSocket accept `Authorization: Bearer <accessToken>`. Do not send access or refresh tokens in query strings, logs, crash reports, analytics, screenshots, or push payloads.
- In production, mobile HTTP and WebSocket connections reject plain HTTP. The server sends HSTS when it observes HTTPS. The app trusts only platform-valid certificates; never disable TLS certificate validation. Optional certificate pinning must include backup pins and a tested rotation/recovery plan.
- Configure `TRUST_PROXY` to the exact trusted reverse-proxy address/CIDR when the app is behind a remote TLS terminator. The default is `loopback`; do not set it to `*`/`true` on a publicly reachable app server. Firewall the app origin so clients cannot bypass the trusted proxy and send bearer credentials over cleartext HTTP.
- WebSocket auth uses the same short-lived Bearer access token in the connection's `Authorization` header. The server derives user, organization, role, and station from the session; it rejects insecure production upgrades, checks a supplied browser `Origin`, revalidates the session periodically, and closes the socket on expiration or revocation. Native clients may omit `Origin`; they must never put the token in the URL.
- Auth and mobile API responses use `Cache-Control: no-store`; responses include `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: no-referrer`. `X-Powered-By` is disabled.

### End-to-end examples

Replace `<api-origin>`, `<tenant-slug-or-public-uuid>`, `<station-id>`, and sample waybills with the values returned by the API. Examples use `curl` for clarity; use the platform's secure credential store in the actual app. Never store tokens in ordinary preferences or source code.

#### 1. Sign in, then load the signed-in identity

```http
POST /api/mobile/v1/auth/login
Content-Type: application/json

{
  "email": "agent@example.com",
  "password": "<entered securely by the user>",
  "tenantIdentifier": "<tenant-slug-or-public-uuid>",
  "deviceName": "Neno Android station handset",
  "appVersion": "1.0.0"
}
```

Successful response (`201 Created`):

```json
{
  "accessToken": "<opaque access token>",
  "refreshToken": "<opaque one-time refresh token>",
  "tokenType": "Bearer",
  "expiresIn": 900,
  "refreshExpiresAt": "2027-01-28T10:00:00.000Z",
  "sessionId": "7eb5f421-fb6f-4cea-b63d-e6db90703e3c"
}
```

Store both token values in Keychain/Android Keystore-backed secure storage. Then:

```http
GET /api/mobile/v1/me
Authorization: Bearer <accessToken>
```

Example response:

```json
{
  "user": {
    "id": "b86a607c-4c63-4d40-8c03-758e966be473",
    "fullName": "Station Agent",
    "email": "agent@example.com",
    "role": "station_agent",
    "systemRole": "none",
    "tenant": {
      "id": "0d9b26a7-4d5d-4e1a-948d-4ab4040ebca7",
      "name": "Neno Courier",
      "slug": "neno-courier"
    },
    "station": {
      "id": "<assigned-station-uuid>",
      "name": "Chuka"
    },
    "stationScope": "station"
  },
  "capabilities": {
    "canReadWorkspace": true,
    "canManageShipments": true,
    "canDispatchManifests": true,
    "canReceiveAtStation": true,
    "canManageDeliveries": false
  },
  "sessionId": "7eb5f421-fb6f-4cea-b63d-e6db90703e3c"
}
```

Capabilities are UI hints, not authorization grants. The server checks authorization again on every request.

#### 2. Load an assigned station queue and scan a parcel

```http
GET /api/mobile/v1/stations/<assigned-station-uuid>/queues?kind=inbound&limit=50
Authorization: Bearer <accessToken>
```

Example response:

```json
{
  "stationId": "<assigned-station-uuid>",
  "kind": "inbound",
  "items": [
    {
      "waybill": "NENO-2026-00125",
      "status": "Dispatched",
      "origin": "Chuka",
      "destination": "Nairobi",
      "manifestNumber": "MAN-2026-00019",
      "updatedAt": "2026-12-29T08:18:00.000Z"
    }
  ],
  "nextCursor": null
}
```

Resolve a scan before acting:

```http
GET /api/mobile/v1/shipments/NENO-2026-00125
Authorization: Bearer <accessToken>
```

Example minimal response:

```json
{
  "waybill": "NENO-2026-00125",
  "status": "Dispatched",
  "serviceType": "Standard",
  "origin": "Chuka",
  "destination": "Nairobi",
  "manifestNumber": "MAN-2026-00019",
  "recipientName": "Verified recipient",
  "updatedAt": "2026-12-29T08:18:00.000Z",
  "allowedActions": ["receive"],
  "events": [
    {
      "status": "Dispatched",
      "detail": "Dispatched on manifest MAN-2026-00019 for Nairobi.",
      "location": "Chuka → Nairobi",
      "actor": "Station Agent",
      "occurredAt": "2026-12-29T08:00:00.000Z"
    }
  ]
}
```

`recipientName` is returned only to an account assigned to the destination station; the response omits phone, email, and address fields.

Then receive the parcel at its destination station:

```http
POST /api/mobile/v1/manifests/MAN-2026-00019/scans
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "waybill": "NENO-2026-00125",
  "clientActionId": "36d74e1b-0253-40ef-bdb2-a5774da20630"
}
```

The server validates the signed-in station, manifest destination/status, and membership of the waybill in that manifest. Successful first scan (`201 Created`):

```json
{
  "waybill": "NENO-2026-00125",
  "action": "receive",
  "status": "At pickup station",
  "stationId": "<assigned-station-uuid>",
  "stationName": "Nairobi",
  "manifestNumber": "MAN-2026-00019",
  "duplicate": false,
  "emailNotifications": {
    "sent": 1,
    "queued": false,
    "reason": null
  }
}
```

If the network times out after the server committed, retry the same body with the **same** `clientActionId`. The server returns the original result with `duplicate: true` and does not apply the transition a second time. Reusing that ID with a different action/waybill returns `409 Conflict`. Generate a new UUID for every distinct physical scan.

For pickup collection, call `POST /api/mobile/v1/station/scans`:

```json
{
  "action": "collect",
  "waybill": "NENO-2026-00125",
  "recipientName": "Verified recipient",
  "clientActionId": "23572e24-d50a-4236-a1ea-0f861c8926ac"
}
```

Successful collection response (`201 Created`):

```json
{
  "waybill": "NENO-2026-00125",
  "action": "collect",
  "status": "Delivered",
  "stationId": "<assigned-station-uuid>",
  "stationName": "Nairobi",
  "manifestNumber": null,
  "duplicate": false,
  "emailNotifications": {
    "sent": 0,
    "queued": true,
    "reason": null
  }
}
```

This changes an eligible parcel to `Delivered` and writes the signed-in staff member and station into the shipment event. Do not send a collection action before confirming the recipient with the station's required process.

#### Forward dispatch-ready parcels

Forwarding currently uses the existing tenant manifest endpoint with the same Bearer access token. The app should offer only parcels with the server-reported `forward` action, then submit their waybills and a selected destination and vehicle:

```http
POST /api/tenant/manifests
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "shipmentIds": ["NENO-2026-00131", "NENO-2026-00132"],
  "destination": "Nairobi",
  "vehicle": "KCT 227A"
}
```

Successful response (`201 Created`):

```json
{
  "id": "MAN-2026-00020",
  "shipmentCount": 2,
  "status": "Dispatched"
}
```

The current endpoint dispatches the manifest immediately and changes linked shipments to `Dispatched`; it does not support a scan-at-origin loading checklist. The destination team can then fetch that manifest and submit per-waybill destination receipt scans.

#### 3. Manifest reconciliation, personal scan history, and device sessions

```http
GET /api/mobile/v1/manifests/MAN-2026-00019
Authorization: Bearer <accessToken>
```

The response contains the manifest shipment list, each shipment's current status and any destination scan time, plus `shipmentCount` and `receivedCount`. Repeat destination scans until expected items are reconciled; the server changes the manifest to `Arrived` when every linked item is at a terminal station outcome. This endpoint currently records destination receipt only; it does not yet support scan-at-origin loading.

```http
GET /api/mobile/v1/me/activity?limit=50
Authorization: Bearer <accessToken>
```

Example response:

```json
{
  "activities": [
    {
      "id": "3956e2fc-5561-44ed-a43b-2376db612611",
      "type": "shipment.receive",
      "waybill": "NENO-2026-00125",
      "station": { "id": "<assigned-station-uuid>", "name": "Nairobi" },
      "outcome": {
        "waybill": "NENO-2026-00125",
        "action": "receive",
        "status": "At pickup station"
      },
      "occurredAt": "2026-12-29T08:30:00.000Z"
    }
  ],
  "nextCursor": null
}
```

It returns only scan actions performed by the signed-in employee.

```http
GET /api/mobile/v1/auth/sessions
Authorization: Bearer <accessToken>
```

Lists that employee's active device sessions. Revoke a lost handset with:

```http
DELETE /api/mobile/v1/auth/sessions/<session-uuid>
Authorization: Bearer <accessToken>
```

Example: `{"success":true,"sessionId":"<session-uuid>"}`.

Example session-list response:

```json
{
  "sessions": [
    {
      "id": "7eb5f421-fb6f-4cea-b63d-e6db90703e3c",
      "deviceName": "Neno Android station handset",
      "appVersion": "1.0.0",
      "createdAt": "2026-12-29T08:00:00.000Z",
      "lastSeenAt": "2026-12-29T08:15:00.000Z",
      "accessExpiresAt": "2026-12-29T08:30:00.000Z",
      "current": true
    }
  ]
}
```

#### 4. Refresh and sign out safely

Before access-token expiry, serialize refresh requests and send:

```http
POST /api/mobile/v1/auth/refresh
Content-Type: application/json

{"refreshToken":"<current-refresh-token>"}
```

The `200` response has the same token fields as login. Replace **both** secure-store tokens immediately; the previous refresh token is now consumed. If the response is `401`, clear local credentials and require sign-in.

Sign out this device with:

```http
POST /api/mobile/v1/auth/logout
Authorization: Bearer <current-accessToken>
```

The response is `{"success":true}`. If the access token has expired, send `{"refreshToken":"<current-refresh-token>"}` as the JSON body instead. Clear all local tokens after the request. A replayed consumed refresh token is treated as possible theft and revokes that device session.

Common error shapes:

```json
{"error":"Mobile session is invalid or expired.","code":"mobile_session_expired"}
```

```json
{"error":"This account can only view its assigned station.","code":"station_scope_denied"}
```

```json
{"error":"This client action ID was already used for a different scan."}
```

The first two are `401`/`403`; the reused scan ID is `409`. Existing tenant API handlers may return `{ "error": "..." }` without a `code`; use the HTTP status and message, and do not assume every endpoint has the same structured error-code set.

### Mobile WebSocket example

Use the same API host and a native WebSocket implementation that supports handshake headers:

```text
wss://<api-origin>/api/tenant/presence/socket
Authorization: Bearer <accessToken>
```

After open, send:

```json
{"type":"metadata","clientKind":"mobile","deviceName":"Neno Android station handset","appVersion":"1.0.0"}
```

The server responds with `{"type":"ready","heartbeatSeconds":30}`. Send `{"type":"heartbeat"}` periodically and listen for the currently supported `notification.created` and role-filtered `payment.updated` event objects described above. Reconnect with bounded exponential backoff; if the socket closes for an expired/revoked session, refresh through HTTPS first. WebSocket events are signals to refetch authoritative API state, not proof that a scan committed. Background notifications require a future APNs/FCM integration.

### Remaining backend work and honest boundary

The implemented mobile APIs include native sign-in, token rotation/revocation, session management, identity/capability bootstrap, station queues, waybill lookup, idempotent receive/collection scans, manifest destination scanning, and the current user's scan history. Existing tenant APIs for shipment updates, manifest creation/dispatch, deliveries, and notifications also accept the same Bearer session and enforce their existing role/station rules.

Still not implemented: private attendance/shift/leave/payslip data APIs (the underlying data models are absent), scan-at-origin manifest loading, full discrepancy/damage capture, push device registration, and server-side rate limits for authenticated operational requests. Do not represent these as working screens until the corresponding backend data model, authorization, and tests exist. The mobile scan idempotency table and mobile device-session tables must be migrated in the master and each tenant database before release.
