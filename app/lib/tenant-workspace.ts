import {
  formatKenyanDateTime,
  type CashflowEntry,
  type KenyaStation,
} from "../data/kenya";
import { moduleByKey, moduleByTitle } from "../data/module-catalog";
import type { InventoryStockLevel, ModuleRecord } from "../data/module-records";
import type {
  DeliveryAssignment,
  DispatchManifest,
  Shipment,
  ShipmentEvent,
} from "../data/operations";
import type { Notice } from "./workspace-types";
import { hasTenantPermission, type TenantStationAssignment } from "./tenant-api";
import {
  hasResourceAction,
  isStationLevelUser,
  tenantResourceActionsForScope,
} from "./tenant-permissions";
import type { AuthenticatedUser } from "./auth";
import type { Pool } from "pg";
import { getMasterDatabase } from "./database";

function dateTime(value: Date | string | null) {
  return value ? formatKenyanDateTime(new Date(value)) : "";
}

function dateOnly(value: Date | string | null) {
  return value ? new Date(value).toISOString().slice(0, 10) : "";
}

function cleanShipmentEventDetail(detail: string, status: string) {
  const cleaned = detail.replace(/:\s*(?:null|undefined)\s*$/i, "").trim();
  return cleaned || `Shipment status updated to ${status.toLowerCase()}.`;
}

export async function loadTenantWorkspace(
  database: Pool,
  user: AuthenticatedUser,
  stationAssignment: TenantStationAssignment | null = null,
  stationAssignmentError: string | null = null,
) {
  const stationScoped = Boolean(stationAssignment);
  const driverScoped = user.tenantRole === "driver";
  const employeesModuleKey = moduleByTitle.get("Employees")?.key ?? "";
  const stationQueryValues = [stationScoped, stationAssignment?.id ?? null];
  const [
    stationsResult,
    destinationStationsResult,
    shipmentsResult,
    eventsResult,
    manifestsResult,
    deliveriesResult,
    financeResult,
    notificationsResult,
    recordsResult,
    inventoryStockResult,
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
         AND (NOT $1::BOOLEAN OR ($2::UUID IS NOT NULL AND s.id = $2))
       WHERE NOT $1::BOOLEAN OR ($2::UUID IS NOT NULL AND s.id = $2)
       GROUP BY s.id
       ORDER BY s.name`,
      stationQueryValues,
    ),
    database.query(
      `SELECT name, status
       FROM stations
       ORDER BY name`,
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
       WHERE (
         NOT $1::BOOLEAN
         OR ($2::UUID IS NOT NULL AND (s.origin_station_id = $2 OR s.destination_station_id = $2))
       )
         AND (
           NOT $3::BOOLEAN
           OR EXISTS (
             SELECT 1
             FROM manifest_shipments driver_link
             JOIN manifests driver_manifest ON driver_manifest.id = driver_link.manifest_id
             JOIN vehicles driver_vehicle ON driver_vehicle.registration = driver_manifest.vehicle_registration
             JOIN module_records driver_employee ON driver_employee.id = driver_vehicle.driver_employee_id
             WHERE driver_link.shipment_id = s.id
               AND driver_employee.module_key = $4
               AND LOWER(driver_employee.fields->>'email') = LOWER($5)
           )
         )
       ORDER BY s.created_at DESC`,
       [...stationQueryValues, driverScoped, employeesModuleKey, user.email],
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
       JOIN shipments s ON s.id = e.shipment_id
       WHERE NOT $1::BOOLEAN
          OR ($2::UUID IS NOT NULL AND (s.origin_station_id = $2 OR s.destination_station_id = $2))
       ORDER BY e.created_at DESC`,
      stationQueryValues,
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
       WHERE (
         NOT $1::BOOLEAN
         OR (
           $2::UUID IS NOT NULL
           AND (
             m.destination_station_id = $2
             OR EXISTS (
               SELECT 1
               FROM manifest_shipments scoped_ms
               JOIN shipments scoped_sh ON scoped_sh.id = scoped_ms.shipment_id
               WHERE scoped_ms.manifest_id = m.id
                 AND scoped_sh.origin_station_id = $2
             )
           )
         )
       )
         AND (
           NOT $3::BOOLEAN
           OR EXISTS (
             SELECT 1
             FROM vehicles driver_vehicle
             JOIN module_records driver_employee ON driver_employee.id = driver_vehicle.driver_employee_id
             WHERE driver_vehicle.registration = m.vehicle_registration
               AND driver_employee.module_key = $4
               AND LOWER(driver_employee.fields->>'email') = LOWER($5)
           )
         )
       GROUP BY m.id, station.name
       ORDER BY m.created_at DESC`,
      [...stationQueryValues, driverScoped, employeesModuleKey, user.email],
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
       WHERE NOT $1::BOOLEAN
          OR ($2::UUID IS NOT NULL AND (sh.origin_station_id = $2 OR sh.destination_station_id = $2))
       ORDER BY d.created_at DESC`,
      stationQueryValues,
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
         WHERE NOT $1::BOOLEAN OR ($2::UUID IS NOT NULL AND f.station_id = $2)
         ORDER BY f.occurred_at DESC`,
        stationQueryValues,
      )
      : Promise.resolve({ rows: [] }),
    database.query(
      `SELECT
         notification.id,
         notification.notification_type,
         notification.title,
         notification.detail,
         notification.read_at,
         notification.created_at,
         shipment.waybill_no
       FROM workspace_notifications notification
       LEFT JOIN shipments shipment ON shipment.id = notification.shipment_id
       WHERE (notification.recipient_user_id IS NULL OR notification.recipient_user_id = $1)
         AND (
           NOT $2::BOOLEAN
           OR (shipment.id IS NULL AND notification.recipient_user_id = $1)
           OR (
             shipment.id IS NOT NULL AND $3::UUID IS NOT NULL
             AND (shipment.origin_station_id = $3 OR shipment.destination_station_id = $3)
           )
         )
       ORDER BY notification.created_at DESC
       LIMIT 100`,
      [user.id, stationScoped, stationAssignment?.id ?? null],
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
       WHERE NOT $1::BOOLEAN
          OR COALESCE(NULLIF(fields->>'location', ''), NULLIF(fields->>'station', ''), NULLIF(location, '')) = (
            SELECT name FROM stations WHERE id = $2
          )
       ORDER BY updated_at DESC`,
      stationQueryValues,
    ),
    database.query(
      `SELECT
         product.id AS product_id,
         product.name AS product_name,
         product.reference AS product_reference,
         COALESCE(product.fields->>'unit', '') AS unit,
         warehouse.id AS warehouse_id,
         warehouse.name AS warehouse_name,
         COALESCE(station.name, '') AS station_name,
         COALESCE(balance.quantity, 0) AS quantity,
         CASE
           WHEN COALESCE(product.fields->>'reorderLevel', product.fields->>'quantity', '') ~ '^[0-9]+([.][0-9]{1,3})?$'
           THEN COALESCE(product.fields->>'reorderLevel', product.fields->>'quantity')::NUMERIC
           ELSE 0
         END AS reorder_level
       FROM module_records product
       CROSS JOIN module_records warehouse
       LEFT JOIN inventory_stock_balances balance
         ON balance.product_id = product.id AND balance.warehouse_id = warehouse.id
       LEFT JOIN stations station
         ON station.id::TEXT = warehouse.fields->>'location'
         OR station.name = warehouse.fields->>'location'
       WHERE product.module_key = $1
         AND LOWER(product.status) = 'active'
         AND warehouse.module_key = $2
         AND LOWER(warehouse.status) NOT IN ('closed', 'inactive')
         AND (
           NOT $3::BOOLEAN
           OR COALESCE(station.name, '') = (SELECT name FROM stations WHERE id = $4)
         )
       ORDER BY product.name, warehouse.name`,
      [
        moduleByTitle.get("Products & Items")?.key ?? "",
        moduleByTitle.get("Warehouses")?.key ?? "",
        stationScoped,
        stationAssignment?.id ?? null,
      ],
    ),
    database.query(
      `SELECT
         vehicle.registration,
         vehicle.route_group,
         vehicle.status,
         vehicle.notes,
         COALESCE(driver_employee.name, vehicle.default_driver_name) AS default_driver_name,
         COALESCE(driver_employee.fields->>'phone', vehicle.default_driver_phone) AS default_driver_phone,
         vehicle.driver_employee_id,
         LOWER(driver_employee.status) AS driver_employee_status,
         driver_employee.fields->>'department' AS driver_department,
         driver_employee.fields->>'email' AS driver_email,
         vehicle.updated_at,
         NOT EXISTS (
           SELECT 1
           FROM manifests manifest
           WHERE manifest.vehicle_registration = vehicle.registration
             AND manifest.status IN ('Draft', 'Dispatched')
         ) AS available
       FROM vehicles vehicle
       LEFT JOIN module_records driver_employee ON driver_employee.id = vehicle.driver_employee_id
       ORDER BY vehicle.registration`,
    ),
  ]);

  const eventsByShipment = new Map<string, ShipmentEvent[]>();
  for (const row of eventsResult.rows) {
    const events = eventsByShipment.get(row.shipment_id) ?? [];
    events.push({
      status: row.status,
      detail: cleanShipmentEventDetail(row.detail, row.status),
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
  const destinationStations = destinationStationsResult.rows.map((row) => ({
    name: row.name,
    status: row.status === "busy" ? "Busy" : row.status === "closed" ? "Closed" as const : "Open" as const,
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
    waybill: row.waybill_no ?? undefined,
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
  const employeeRecords = moduleRecords.filter((record) => record.moduleKey === employeesModuleKey);
  const employeeEmails = employeeRecords
    .map((record) => record.fields.email?.trim().toLowerCase())
    .filter((email): email is string => Boolean(email));
  if (employeeEmails.length > 0) {
    const accessResult = await getMasterDatabase().query<{
      email: string;
      role: string;
      access_active: boolean;
    }>(
      `WITH employee_access AS (
         SELECT LOWER(user_account.email) AS email, membership.role,
                (membership.status = 'active') AS access_active,
                membership.created_at
         FROM tenant_memberships membership
         JOIN platform_users user_account ON user_account.id = membership.user_id
         WHERE membership.tenant_id = $1 AND LOWER(user_account.email) = ANY($2::TEXT[])
         UNION ALL
         SELECT LOWER(invitation.email), invitation.tenant_role,
                TRUE, invitation.created_at
         FROM platform_invitations invitation
         WHERE invitation.tenant_id = $1 AND invitation.invitation_type = 'tenant_member'
           AND invitation.accepted_at IS NULL AND invitation.revoked_at IS NULL
           AND invitation.expires_at > NOW() AND LOWER(invitation.email) = ANY($2::TEXT[])
       )
       SELECT DISTINCT ON (email) email, role, access_active
       FROM employee_access
       ORDER BY email, access_active DESC, created_at DESC`,
      [user.tenantId, employeeEmails],
    );
    const accessByEmail = new Map(accessResult.rows.map((access) => [access.email, access]));
    for (const employee of employeeRecords) {
      const email = employee.fields.email?.trim().toLowerCase();
      const access = email ? accessByEmail.get(email) : undefined;
      const fields = { ...employee.fields };
      delete fields.accessStation;
      employee.fields = access?.access_active
        ? { ...fields, platformAccess: "true", accessRole: access.role }
        : fields;
    }
  }

  const inventoryStockLevels: InventoryStockLevel[] = inventoryStockResult.rows.map((row) => ({
    productId: row.product_id,
    productName: row.product_name,
    productReference: row.product_reference,
    unit: row.unit,
    warehouseId: row.warehouse_id,
    warehouseName: row.warehouse_name,
    stationName: row.station_name,
    quantity: Number(row.quantity),
    reorderLevel: Number(row.reorder_level),
  }));

  const vehiclesModuleKey = moduleByTitle.get("Vehicles")?.key;
  if (vehiclesModuleKey) {
    for (const vehicle of vehiclesResult.rows) {
      moduleRecords.push({
        id: `vehicle-${vehicle.registration}`,
        moduleKey: vehiclesModuleKey,
        name: vehicle.registration,
        reference: vehicle.registration,
        status: ({
          active: "Active",
          busy: "Busy",
          maintenance: "Maintenance",
          retired: "Retired",
        } as Record<string, string>)[vehicle.status] ?? vehicle.status,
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
          assignedDriver: vehicle.driver_employee_id ?? "",
          driverPhone: vehicle.default_driver_phone ?? "",
          driverEmployeeId: vehicle.driver_employee_id ?? "",
          "Default driver": vehicle.default_driver_name ?? "",
          "Driver phone": vehicle.default_driver_phone ?? "",
          "Operational status": vehicle.status,
        },
      });
    }
  }

  const canView = (title: string) => {
    const key = moduleByTitle.get(title)?.key;
    if (!key) return false;
    if (user.permissionMap === null) {
      return isStationLevelUser(user)
        ? tenantResourceActionsForScope(key, true).includes("view")
        : true;
    }
    return hasResourceAction(user, key, "view") === true;
  };
  const canViewFinance = (entry: CashflowEntry) =>
    canView(entry.type === "Income" ? "Income" : "Expenses")
    || canView("Financial Overview");
  return {
    stations: driverScoped
      || (!canView("All Stations") && !canView("Station Overview"))
      ? []
      : stations,
    destinationStations: driverScoped || !canView("Shipments & Consignments")
      ? []
      : destinationStations,
    shipments: driverScoped || !canView("Shipments & Consignments") ? [] : shipments,
    notices: driverScoped
      || (!isStationLevelUser(user) && !canView("Notification Settings"))
      ? []
      : notices,
    moduleRecords: driverScoped ? [] : moduleRecords.filter((record) =>
      canView(moduleByKey.get(record.moduleKey)?.title ?? "")),
    inventoryStockLevels: driverScoped || !canView("Station Stock") ? [] : inventoryStockLevels,
    cashflowEntries: driverScoped ? [] : cashflowEntries.filter(canViewFinance),
    manifests: !canView("Dispatch & Manifests")
      ? []
      : canView("Shipments & Consignments")
        ? manifests
        : manifests.map((manifest) => ({ ...manifest, shipmentIds: [] })),
    deliveries: driverScoped || !canView("Deliveries") ? [] : deliveries,
    currentStation: driverScoped ? null : stationAssignment,
    stationAssignmentError: driverScoped ? null : stationAssignmentError,
    vehicles: driverScoped || !canView("Vehicles") ? [] : vehiclesResult.rows
      .filter((row) => row.status === "active"
        && row.available
        && row.driver_employee_id
        && row.driver_employee_status === "active"
        && row.driver_department?.trim().toLowerCase() === "driver"
        && row.driver_email
        && row.default_driver_name
        && row.default_driver_phone)
      .map((row) => ({
        registration: row.registration,
        driverName: row.default_driver_name ?? "",
        driverPhone: row.default_driver_phone ?? "",
      })),
  };
}
