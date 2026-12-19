# Logistic360 by Silva Valley Technologies

A multi-organization Next.js logistics platform by Silva Valley Technologies. Neno Courier is the initial tenant workspace.

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Database and first administrator

Copy `.env.example` to `.env` and set the master-platform and Neno tenant PostgreSQL URLs. Keep `.env` private; it is ignored by Git.

Apply the initial platform and tenant schemas with:

```bash
npm run db:migrate
```

The first visit opens `/setup` when the master database has no users. The first account is assigned the platform `super_admin` role; setup closes after that account is created. Platform administrators sign in at `/login`, which opens the Logistic360 control center.

Platform administrators manage courier organizations at `/platform-admin`. Organizations can request onboarding at `/register`; registration creates a pending tenant and owner account but does not grant access. Each organization uses its own URL namespace: `/{organizationSlug}/login`, `/{organizationSlug}/{workspace}`, and `/{organizationSlug}/track`. Organization UUIDs are also accepted as route identifiers and redirect to the canonical slug URL. For example, Neno Courier uses `/neno-courier/login` and `/neno-courier/business-intelligence`. The tenant login page identifies the organization before credentials are entered. The legacy `/login` route is reserved for Logistic360 platform administrators.

The platform organization registry supports activation, suspension, and audited administrator access to active workspaces whose dedicated databases are ready. When a platform administrator opens an organization, the platform account remains distinct from tenant accounts; the workspace displays an access banner with a return action. Entry and exit are recorded in the master database audit log. Run `npm run db:migrate` to apply the master migration that enables these scoped sessions.

Provision a separate PostgreSQL database for each organization and configure its URL on the server using `DATABASE_TENANT_<SLUG>_URL`, where the uppercase slug replaces hyphens with underscores (for example, `sunrise-express` uses `DATABASE_TENANT_SUNRISE_EXPRESS_URL`). Tenant URLs must point to separate databases and must not reuse the master or Neno database. Run `npm run db:migrate` after setting the tenant URL. The platform dashboard verifies the tenant migrations and prevents activation until the dedicated database is ready. Activation enables the pending owner membership; suspension disables tenant access.

Database provisioning is intentionally manual: the application does not currently have credentials to create databases on a hosting provider. Never submit database URLs through the public registration form.

The tenant migrations initialize the supplied Kenyan stations and fleet registrations, shipment and event tables, manifests, delivery assignments, finance categories, generic module records, and persistent in-app notifications. Operational records are stored in the Neno tenant database.

## Install as an app

The App Router manifest and 192px/512px icons support browser installation in standalone mode. Use the browser's Install app action while serving locally on `localhost`, or deploy over HTTPS. The manifest is available at `/manifest.webmanifest`.

## Database-backed workflows

- Create shipments with transaction-safe waybill allocation, an initial event, and a linked invoice. Shipment and payment amounts are in KES.
- Import UTF-8 CSV shipments with required `sender,recipient,from,to,shippingCharges` columns. Optional columns include `service,originStation,destinationStation,senderPhone,recipientPhone,description,quantity,weightKg,additionalCharges,discount,taxRate`. Invalid rows are skipped by the UI and accepted rows are saved in one database transaction with new waybills.
- Review shipment details and timeline, and apply server-validated status transitions.
- Create, dispatch, receive, and close manifests using configured vehicles and destination stations. Receiving a manifest records shipment events and queues notifications for recipients and the assigned transporter.
- Assign deliveries to riders, record dispatch, delivery attempts, handover recipient and notes, and retry failed attempts.
- Create and update station status and record financial entries against the configured income/expense categories. Reports use database-backed shipment and ledger entries.
- Read public shipment status at `/{organizationSlug}/track` or `/{organizationSlug}/track/<waybill>`. Public tracking only returns waybill, route, service, status, event locations, and timestamps; it does not expose customer names or contact details.
- Save generic records for departmental workspaces in the tenant database. Workspaces with external dependencies remain clearly identified as previews rather than live provider integrations.
- Use the supplied Kenyan station network, fleet registrations, and KES currency. Resize or collapse the navigation panel; UI preferences are stored in the current browser.

## Operational boundaries

The master database has no user until the platform administrator completes `/setup`; setup creates the first super administrator and closes afterward. Do not seed a shared or default password.

The API enforces a fixed server-side permission map for tenant roles. The settings screen's editable role-permission preview is not a persisted role-policy editor. Customer and rider self-service portals are previews and do not yet provide account-level ownership or rider authentication. Digital signatures/photos, GPS, payment processing, and other external integrations are not connected.

Shipment, delivery, and manifest notifications are saved to the database outbox. No SMS/email provider or outbox worker is configured, so queued messages are not delivered externally. Manually entered payment status is not a provider-confirmed payment.

## Checks

```bash
npm run lint
npx tsc --noEmit
npm run build
node --env-file=.env scripts/migrate.mjs
```
