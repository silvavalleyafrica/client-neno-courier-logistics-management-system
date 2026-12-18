# Neno Courier Operations

A Next.js logistics workspace for Neno Courier, with shipment and station workflows plus operational, finance, fleet, HR, procurement, inventory, reporting, administration, and portal workspaces.

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Install as an app

The App Router manifest and 192px/512px icons support browser installation in standalone mode. Use the browser's Install app action while serving locally on `localhost`, or deploy over HTTPS. The manifest is available at `/manifest.webmanifest`.

## Included workflows

- Create shipments with generated waybill numbers and a shipment timeline.
- Import shipments from CSV using required `sender,recipient,from,to,shippingCharges` columns. Shipment charge and other monetary columns are in KES. Optional columns include `service,originStation,destinationStation,senderPhone,recipientPhone,description,quantity,weightKg,additionalCharges,discount,taxRate`; invalid rows are skipped with a count, and each accepted shipment gets a local invoice.
- Search and filter shipments, inspect details, and update shipment status.
- Record station arrivals and collections; arrival updates are added to the workspace notification feed.
- Track a shipment by waybill and review its status history.
- Review shipment counts, status distribution, route mix, station occupancy, and delivery activity derived from the current browser records. Historical comparisons and live network analytics require a connected backend.
- Review KES-denominated income and operating expenses in Business Intelligence, including Airtime, Subsistence, Fare, Stationery, Loading & Offloading, Wages, Miscellaneous, and Commission. Add local income or expense entries and export the totals; starter amounts are illustrative demo figures.
- Use the supplied Kenyan station network and fleet registry, including the listed Mombasa-bound bus registrations, for station operations, vehicle records, and dispatch manifests.
- Navigate department workspaces for courier operations, stations, customers, fleet, billing, finance, procurement, inventory, HR, payroll, reports, integrations, documents, and administration.
- Use shared record workspaces with search, status filters, sorting, pagination, CSV export, create/edit/delete, and bulk actions.
- Preview role-based workspace visibility and access settings, customer self-service tracking/booking, and rider delivery workflows.
- Open rider and customer portals in their own role-oriented workspaces; they are kept out of the staff operations sidebar.
- Validate balanced debit and credit totals before saving a journal entry.
- Navigate each workspace from its own path, such as `/shipments-and-consignments`, `/dispatch-and-manifests`, and `/invoices`; legacy `?workspace=` links are redirected to the matching path.
- Use larger, responsive typography and a clearer sidebar with distinct workbench layouts for finance, purchasing, inventory, fleet, people, workflow, CRM, reporting, and administration areas.
- Resize or collapse the navigation panel; its width and collapsed state are saved in the current browser.

## Demo and production boundary

The app runs without a backend. Sample records and changes are stored in this browser's local storage, and role selection is a preview rather than authentication or server-side authorization. Many ERP pages use the shared illustrative record workspace; their entries are not connected to operational accounting, payroll, procurement, or inventory systems. In-app notifications are local only. Payment processing, GPS, proof-of-delivery capture, external messaging, and integrations are not connected.

The starter workspace is localized for Kenya: station names and fleet registrations are configured in `app/data/kenya.ts`, and currency displays use Kenyan shillings (KES). Initial income and expense entries are clearly identified as illustrative, not company accounts. When loading an older browser demo, the known Ghanaian/Nigerian sample shipments, stations, and generic sample records are replaced with localized samples; user-added records are retained.

Shipment CSV imports must be UTF-8 CSV with a header row. `shippingCharges` is numeric; optional numeric fields default to zero (or quantity to one). Imported bookings default to `Standard` service and `Awaiting payment`. Every accepted row is assigned a new waybill, booked status, and a linked local invoice; source waybills are not reused.

For production use, connect the workflows to an authenticated API and durable database, enforce permissions server-side, and configure the required payment, messaging, GPS, and other service providers.
