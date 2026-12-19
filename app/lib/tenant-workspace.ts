import {
  formatKenyanDateTime,
  type CashflowEntry,
  type KenyaStation,
} from "../data/kenya";
import { moduleByTitle } from "../data/module-catalog";
import type { ModuleRecord } from "../data/module-records";
import type {
  DeliveryAssignment,
  DispatchManifest,
  Shipment,
  ShipmentEvent,
} from "../data/operations";
import type { Notice } from "./workspace-types";
import { hasTenantPermission } from "./tenant-api";
import type { AuthenticatedUser } from "./auth";
import type { Pool } from "pg";

function dateTime(value: Date | string | null) {
  return value ? formatKenyanDateTime(new Date(value)) : "";
}

function dateOnly(value: Date | string | null) {
  return value ? new Date(value).toISOString().slice(0, 10) : "";
}

export async function loadTenantWorkspace(
  database: Pool,
  user: AuthenticatedUser,
) {
  const [
    stationsResult,
    shipmentsResult,
    eventsResult,
    manifestsResult,
    deliveriesResult,
    financeResult,
    notificationsResult,
    recordsResult,
    vehiclesResult,
  ] = await Promise.all([
    database.query(
      `SELECT
         s.id,
         s.station_code,
         s.name,
         s.town,
         s.county,
         s.address,
         s.contact_phone,
         s.contact_email,
         s.manager_name,
         s.capacity,
         s.status,
         s.operating_hours,
         s.mpesa_till_reference,
         COUNT(sh.id) FILTER (WHERE sh.status IN ('At pickup station', 'Awaiting collection'))::INTEGER AS parcels
       FROM stations s
       LEFT JOIN shipments sh ON sh.destination_station_id = s.id
       GROUP BY s.id
       ORDER BY s.name`,
    ),
    database.query(
      `SELECT
         s.id,
         s.waybill_no,
         s.sender_name,
         s.sender_phone,
         s.sender_email,
         s.sender_address,
         s.recipient_name,
         s.recipient_phone,
         s.recipient_email,
         s.delivery_address,
         origin.name AS origin_station,
         destination.name AS destination_station,
         s.service_type,
         s.status,
         s.category,
         s.description,
         s.quantity,
         s.weight_kg,
         s.dimensions,
         s.declared_value,
         s.delivery_method,
         s.created_at,
         s.expected_delivery_at,
         s.shipping_charges,
         s.additional_charges,
         s.discount,
         s.tax,
         s.payment_method,
         s.payment_status,
         s.internal_notes,
         s.updated_at,
         m.manifest_number,
         d.id AS delivery_id,
         d.recipient_name AS confirmed_recipient,
         d.proof_notes
       FROM shipments s
       JOIN stations origin ON origin.id = s.origin_station_id
       JOIN stations destination ON destination.id = s.destination_station_id
       LEFT JOIN manifest_shipments ms ON ms.shipment_id = s.id
       LEFT JOIN manifests m ON m.id = ms.manifest_id
       LEFT JOIN delivery_assignments d ON d.shipment_id = s.id
       ORDER BY s.created_at DESC`,
    ),
    database.query(
      `SELECT
         e.shipment_id,
         e.status,
         e.detail,
         e.location,
         e.actor_name,
         e.created_at
       FROM shipment_events e
       ORDER BY e.created_at DESC`,
    ),
    database.query(
      `SELECT
         m.id,
         m.manifest_number,
         station.name AS destination,
         COALESCE(
           ARRAY_AGG(sh.waybill_no ORDER BY sh.waybill_no)
             FILTER (WHERE sh.waybill_no IS NOT NULL),
           ARRAY[]::TEXT[]
         ) AS shipment_ids,
         m.vehicle_registration,
         m.driver_name,
         m.driver_phone,
         m.route,
         m.departure_at,
         m.expected_arrival_at,
         m.status,
         m.created_at,
         m.received_by,
         m.discrepancy_notes
       FROM manifests m
       JOIN stations station ON station.id = m.destination_station_id
       LEFT JOIN manifest_shipments ms ON ms.manifest_id = m.id
       LEFT JOIN shipments sh ON sh.id = ms.shipment_id
       GROUP BY m.id, station.name
       ORDER BY m.created_at DESC`,
    ),
    database.query(
      `SELECT
         d.id,
         sh.waybill_no,
         COALESCE(d.rider_name, r.full_name, 'Unassigned rider') AS rider,
         r.phone AS rider_phone,
         d.route,
         d.instructions,
         d.scheduled_at,
         d.status,
         d.attempt_count,
         d.recipient_name,
         d.proof_notes,
         d.completed_at
       FROM delivery_assignments d
       JOIN shipments sh ON sh.id = d.shipment_id
       LEFT JOIN riders r ON r.id = d.rider_id
       ORDER BY d.created_at DESC`,
    ),
    hasTenantPermission(user, "finance:read")
      ? database.query(
        `SELECT
           f.id,
           f.entry_type,
           category.category_name,
           f.amount_kes,
           f.occurred_at,
           COALESCE(station.name, 'Network-wide') AS station,
           COALESCE(f.reference, '') AS reference,
           f.description
         FROM financial_entries f
         JOIN finance_categories category ON category.id = f.category_id
         LEFT JOIN stations station ON station.id = f.station_id
         ORDER BY f.occurred_at DESC`,
      )
      : Promise.resolve({ rows: [] }),
    database.query(
      `SELECT id, notification_type, title, detail, read_at, created_at
       FROM workspace_notifications
       WHERE recipient_user_id IS NULL OR recipient_user_id = $1
       ORDER BY created_at DESC
       LIMIT 100`,
      [user.id],
    ),
    database.query(
      `SELECT
         id,
         module_key,
         name,
         reference,
         status,
         owner,
         location,
         amount_kes,
         notes,
         fields,
         updated_at
       FROM module_records
       ORDER BY updated_at DESC`,
    ),
    database.query(
      `SELECT registration, route_group, status, notes, updated_at
       FROM vehicles
       ORDER BY registration`,
    ),
  ]);

  const eventsByShipment = new Map<string, ShipmentEvent[]>();
  for (const row of eventsResult.rows) {
    const events = eventsByShipment.get(row.shipment_id) ?? [];
    events.push({
      status: row.status,
      detail: row.detail,
      location: row.location,
      actor: row.actor_name ?? undefined,
      time: dateTime(row.created_at),
    });
    eventsByShipment.set(row.shipment_id, events);
  }

  const stations: KenyaStation[] = stationsResult.rows.map((row) => ({
    id: row.id,
    code: row.station_code,
    name: row.name,
    location: row.address || `${row.town}, Kenya`,
    county: row.county ?? undefined,
    phone: row.contact_phone ?? undefined,
    email: row.contact_email ?? undefined,
    manager: row.manager_name ?? "Station team",
    capacity: row.capacity,
    parcels: row.parcels,
    status: row.status === "busy" ? "Busy" : row.status === "closed" ? "Closed" : "Open",
    operatingHours: row.operating_hours ?? "Hours not configured",
    mpesaTill: row.mpesa_till_reference ?? undefined,
  }));

  const shipments: Shipment[] = shipmentsResult.rows.map((row) => ({
    id: row.waybill_no,
    sender: row.sender_name,
    recipient: row.recipient_name,
    from: row.origin_station,
    to: row.destination_station,
    service: row.service_type,
    status: row.status,
    date: dateTime(row.updated_at),
    amount: Number(row.shipping_charges) + Number(row.additional_charges) - Number(row.discount) + Number(row.tax),
    station: row.destination_station,
    events: eventsByShipment.get(row.id) ?? [],
    senderPhone: row.sender_phone ?? undefined,
    senderEmail: row.sender_email ?? undefined,
    senderAddress: row.sender_address ?? undefined,
    recipientPhone: row.recipient_phone ?? undefined,
    recipientEmail: row.recipient_email ?? undefined,
    deliveryAddress: row.delivery_address ?? undefined,
    originStation: row.origin_station,
    destinationStation: row.destination_station,
    category: row.category ?? undefined,
    description: row.description ?? undefined,
    quantity: row.quantity,
    weightKg: row.weight_kg === null ? undefined : Number(row.weight_kg),
    dimensions: row.dimensions ?? undefined,
    declaredValue: Number(row.declared_value),
    deliveryMethod: row.delivery_method,
    expectedDeliveryDate: dateOnly(row.expected_delivery_at),
    shippingCharges: Number(row.shipping_charges),
    additionalCharges: Number(row.additional_charges),
    discount: Number(row.discount),
    tax: Number(row.tax),
    paymentMethod: row.payment_method ?? undefined,
    paymentStatus: row.payment_status,
    internalNotes: row.internal_notes ?? undefined,
    manifestId: row.manifest_number ?? undefined,
    deliveryAssignmentId: row.delivery_id ?? undefined,
    recipientConfirmed: row.confirmed_recipient ?? undefined,
    proofNotes: row.proof_notes ?? undefined,
  }));

  const manifests: DispatchManifest[] = manifestsResult.rows.map((row) => ({
    id: row.manifest_number,
    destination: row.destination,
    shipmentIds: row.shipment_ids,
    vehicle: row.vehicle_registration ?? "",
    driver: row.driver_name ?? "",
    driverPhone: row.driver_phone ?? undefined,
    route: row.route,
    departureAt: dateTime(row.departure_at),
    expectedArrival: dateTime(row.expected_arrival_at),
    status: row.status,
    createdAt: dateTime(row.created_at),
    receivedBy: row.received_by ?? undefined,
    discrepancyNotes: row.discrepancy_notes ?? undefined,
  }));

  const deliveries: DeliveryAssignment[] = deliveriesResult.rows.map((row) => ({
    id: row.id,
    waybill: row.waybill_no,
    rider: row.rider,
    riderPhone: row.rider_phone ?? undefined,
    route: row.route,
    instructions: row.instructions ?? "",
    scheduledAt: dateTime(row.scheduled_at),
    status: row.status,
    attemptCount: row.attempt_count,
    recipientName: row.recipient_name ?? undefined,
    proofNotes: row.proof_notes ?? undefined,
    completedAt: dateTime(row.completed_at) || undefined,
  }));

  const cashflowEntries: CashflowEntry[] = financeResult.rows.map((row) => ({
    id: row.id,
    type: row.entry_type === "income" ? "Income" : "Expense",
    category: row.category_name,
    amount: Number(row.amount_kes),
    date: dateOnly(row.occurred_at),
    station: row.station,
    reference: row.reference,
    description: row.description,
  }));

  const notices: Notice[] = notificationsResult.rows.map((row) => ({
    id: row.id,
    title: row.title,
    detail: row.detail,
    time: dateTime(row.created_at),
    unread: row.read_at === null,
    kind: row.notification_type,
  }));

  const moduleRecords: ModuleRecord[] = recordsResult.rows.map((row) => ({
    id: row.id,
    moduleKey: row.module_key,
    name: row.name,
    reference: row.reference,
    status: row.status,
    owner: row.owner,
    location: row.location,
    amount: Number(row.amount_kes),
    notes: row.notes,
    fields: row.fields,
    updatedAt: dateTime(row.updated_at),
  }));

  const vehiclesModuleKey = moduleByTitle.get("Vehicles")?.key;
  if (vehiclesModuleKey) {
    for (const vehicle of vehiclesResult.rows) {
      moduleRecords.push({
        id: `vehicle-${vehicle.registration}`,
        moduleKey: vehiclesModuleKey,
        name: vehicle.registration,
        reference: vehicle.registration,
        status: vehicle.status === "active" ? "Active" : vehicle.status,
        owner: "Fleet operations",
        location: vehicle.route_group,
        amount: 0,
        notes: vehicle.notes ?? "",
        updatedAt: dateTime(vehicle.updated_at),
        fields: {
          vehicleType: vehicle.registration,
          route: vehicle.route_group,
          "Vehicle registration": vehicle.registration,
          "Fleet assignment": vehicle.route_group,
          "Operational status": vehicle.status,
        },
      });
    }
  }

  return {
    stations,
    shipments,
    notices,
    moduleRecords,
    cashflowEntries,
    manifests,
    deliveries,
  };
}
