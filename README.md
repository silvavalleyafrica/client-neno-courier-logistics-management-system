# Cargo360 by Silva Valley Technologies

A multi-organization Vite and Node logistics platform by Silva Valley Technologies. Neno Courier is the initial tenant workspace.

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3002](http://localhost:3002). Vite serves the client while the Node API server runs on port 3003 and is proxied by Vite. In production, `npm run start` serves the Vite build and API from port 3002.

## Database and first administrator

Copy `.env.example` to `.env` and set the master-platform and Neno tenant PostgreSQL URLs. Keep `.env` private; it is ignored by Git.

Apply the initial platform and tenant schemas with:

```bash
npm run db:migrate
```

The first visit opens `/setup` when the master database has no users. The first account is assigned the platform `super_admin` role; setup closes after that account is created. All users sign in at `/login` with a shared master-database account and are taken to `/access`, where they can select an organization or platform service assigned to them. A URL such as `/{organizationPublicId}/login` opens a sign-in page scoped to a specific organization and displays its name.

Platform administrators manage Cargo360 from `/platform-admin`, with separate workspaces for overview, organizations, onboarding, plans and subscriptions, platform users, support tickets, platform settings, and the audit log. Platform administrators can invite support operators from the platform users page. Organizations can request onboarding at `/register`; registration generates an opaque UUID for organization URLs, creates or reuses the owner account, and does not grant access until approved. Each organization uses its public UUID in its URL namespace: `/{organizationPublicId}/login`, `/{organizationPublicId}/{workspace}`, and `/{organizationPublicId}/track`. Legacy organization slugs are redirected to the UUID route. The scoped login page identifies the organization before credentials are entered. Organization slugs remain internal for database configuration and are not requested during signup.

The platform organization registry supports activation, suspension, and audited administrator access to active workspaces whose dedicated databases are ready. When a platform administrator opens an organization, the platform account remains distinct from tenant accounts; the workspace displays an access banner with a return action. Entry and exit are recorded in the master database audit log. Run `npm run db:migrate` to apply the master migration that enables these scoped sessions.

Provision a separate PostgreSQL database for each organization and configure its URL on the server using `DATABASE_TENANT_<SLUG>_URL`, where the uppercase slug replaces hyphens with underscores (for example, `sunrise-express` uses `DATABASE_TENANT_SUNRISE_EXPRESS_URL`). Tenant URLs must point to separate databases and must not reuse the master or Neno database. Run `npm run db:migrate` after setting the tenant URL. The platform dashboard verifies the tenant migrations and prevents activation until the dedicated database is ready. Activation enables the pending owner membership; suspension disables tenant access.

Database provisioning is intentionally manual: the application does not currently have credentials to create databases on a hosting provider. Never submit database URLs through the public registration form.

The tenant migrations initialize the supplied Kenyan stations and fleet registrations, shipment and event tables, manifests, delivery assignments, finance categories, generic module records, and persistent in-app notifications. Set each vehicle's default driver name and phone in Fleet → Vehicles; dispatch uses those details to prefill the assignment. Operational records are stored in the Neno tenant database.

Email uses Resend. Set `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, and `APP_BASE_URL` in the private runtime environment; production `APP_BASE_URL` must be HTTPS. `CARGO360_SUPPORT_EMAIL` optionally receives alerts for new support tickets. Do not commit credentials.

## Install as an app

The web manifest and 192px/512px icons support browser installation in standalone mode. Use the browser's Install app action while serving locally on `localhost`, or deploy over HTTPS. The manifest is available at `/manifest.webmanifest`.

## Database-backed workflows

- Create shipments with transaction-safe waybill allocation, an initial event, and a linked invoice. Shipment and payment amounts are in KES.
- Import UTF-8 CSV shipments with required `sender,recipient,from,to,shippingCharges` columns. Optional columns include `service,originStation,destinationStation,senderPhone,recipientPhone,description,quantity,weightKg,additionalCharges,discount,taxRate`. Invalid rows are skipped by the UI and accepted rows are saved in one database transaction with new waybills.
- Review shipment details and timeline, and apply server-validated status transitions.
- Dispatch selected shipments from the route-based queue by assigning an available vehicle; the driver's saved name and phone prefill automatically, with no departure or ETA entry. At the destination, receive individual or selected parcels from the inbound queue, filtered by vehicle, then verify recipients when recording collections. Receipt events and notifications are recorded per shipment.
- Assign deliveries to riders, record dispatch, delivery attempts, handover recipient and notes, and retry failed attempts.
- Create organization support tickets from `/{organizationPublicId}/support-tickets`; workspace administrators can invite team members and revoke pending invitations from Settings. Cargo360 platform support can triage, assign, update, and reply to those tickets from `/platform-admin/support`.
- Account recovery and one-time invitations use expiring, single-use tokens. Configure Resend and the canonical application URL to deliver the related emails.
- Create and update station status and record financial entries against the configured income/expense categories. Reports use database-backed shipment and ledger entries.
- Read public shipment status at `/{organizationPublicId}/track` or `/{organizationPublicId}/track/<waybill>`. Public tracking only returns waybill, route, service, status, event locations, and timestamps; it does not expose customer names or contact details.
- Save generic records for departmental workspaces in the tenant database. External connections require server-side provider configuration and are not activated by editing these records.
- Use the supplied Kenyan station network, fleet registrations, and KES currency. Resize or collapse the navigation panel; UI preferences are stored in the current browser.

## Operational boundaries

The master database has no user until the platform administrator completes `/setup`; setup creates the first super administrator and closes afterward. Do not seed a shared or default password.

Tenant access has three levels: Cargo360 platform super administrator, organization administrator (HQ/network-wide), and station administrator (one station only). Existing memberships without a custom permission map retain their role-based defaults. Organization administrators can configure employee page access and view/create/update/delete actions; explicit permissions are enforced by tenant APIs and protected workspace responses. The single employee Work station / location selection sets HQ or station scope. Platform super administrator access is not assignable as a tenant employee role.

The additive master migration `db/migrations/master/008_tenant_resource_permissions.sql` must be applied to each master database before deploying this permission-aware application. It adds nullable JSONB permission maps to tenant memberships and invitations; `NULL` preserves existing role behavior. Do not apply tenant migrations for this change.

Public waybill tracking is available; customer account ownership, rider-to-assignment linking, digital signatures/photos, GPS, online payment processing, and other external integrations require additional configuration and are not enabled by default.

Shipment email notices are dispatched from the tenant outbox through Resend after shipment, delivery, and manifest updates commit, with bounded retries. SMS notices remain queued until an SMS provider is configured. Manually entered payment status is not a provider-confirmed payment.

## Checks

```bash
npm run lint
npm run build
node --env-file=.env scripts/migrate.mjs
```
# Employee seats, billing, and device presence

Apply the additive master-database migration `db/migrations/master/007_employee_seats_billing_presence.sql` and tenant migration `db/migrations/tenant/006_employee_email_unique.sql` with the normal `npm run db:migrate` deployment step before enabling employee platform access. Existing plans, subscriptions, memberships, and invitations are retained. The plan seat rate defaults to KES 500 per month; super administrators can change it under Platform admin → Plans & subscriptions. An invited seat creates one auditable first-year invoice (12 months upfront). Monthly invoices after the first-year term are generated idempotently from the billing view. Payment recording is manual; no payment gateway or automatic collection is configured.

Employee sign-in is email/password invitation only. An organization administrator can enable billable Platform access on an employee profile, choose a workspace role, set HQ or one station using Work station / location, and customize per-resource actions for non-admin roles. The `admin` role is labeled Organization Admin at HQ and Station Admin at a station. Station-scoped membership access remains enforced by server-side workspace reads and operational APIs. Disabling access revokes pending invitations or membership sessions; employees without this toggle do not create billable seats.

## Device-presence socket contract

Authenticated browser/mobile clients may connect to `wss://<workspace-host>/api/tenant/presence/socket` (use `ws://` only in local development). The handshake uses the existing secure Cargo360 session cookie; clients must not send user IDs, tenant IDs, station IDs, passwords, bearer tokens, or session tokens in the URL or messages. Browser clients must send a same-origin `Origin`; non-browser clients must authenticate with the established session cookie. The server derives organization, user, and station scope from the validated session/membership.

After connection, clients may send one metadata message:

```json
{"type":"metadata","clientKind":"mobile","deviceName":"Android handset","appVersion":"1.2.0"}
```

`clientKind` is one of `web`, `mobile`, `desktop`, or `other`; device name and app version are length-limited and sanitized. Send `{"type":"heartbeat"}` periodically (30 seconds recommended). The server also uses WebSocket ping/pong, records connect/last-seen/disconnect timestamps, revalidates the session periodically, limits concurrent connections per user, and marks stale connections offline. A successful handshake responds with `{"type":"ready","heartbeatSeconds":30}`. Presence metadata contains no credentials. Connected Devices in the tenant workspace lists only the viewer's organization (or assigned station); platform super administrators can see presence across organizations.

The server sends best-effort JSON events to authenticated clients; clients cannot publish events or choose their tenant/user/station. `stationId: null` means organization-wide. Station events are delivered to that station and HQ/network-wide accounts. Payment events are additionally limited to tenant roles with finance-read access. Event payloads:

```json
{"type":"notification.created","eventId":"uuid","occurredAt":"2026-12-23T11:00:00.000Z","stationId":"uuid-or-null","notificationType":"arrival","title":"Parcel ready at Westlands","detail":"WB-123 is ready for collection.","waybill":"WB-123"}
{"type":"payment.updated","eventId":"uuid","occurredAt":"2026-12-23T11:00:00.000Z","stationId":"uuid-or-null","paymentKind":"customer","reference":"MPESA-123","amountKes":2500,"status":"Verified","invoiceReference":""}
```

Shipment notification events are emitted after the tenant transaction commits; customer and supplier payment create/update workflows send payment alerts. Web clients refresh workspace data and show an accessible toast on receipt. Mobile clients should likewise treat these as change hints and refresh through authenticated APIs because socket delivery is not a durable queue and reconnects do not replay missed events. This contract provides notifications and payment alerts, not chat.
