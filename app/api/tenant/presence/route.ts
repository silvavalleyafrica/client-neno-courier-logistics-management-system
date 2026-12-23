import { getMasterDatabase, getTenantDatabase } from "@/app/lib/database";
import { apiJson, requireTenantApiContext } from "@/app/lib/tenant-api";

export const dynamic = "force-dynamic";

async function addMissingStationNames<T extends {
  station_id: string | null;
  station_name: string;
  tenant_slug?: string;
}>(devices: T[], fallbackTenantSlug?: string) {
  const grouped = new Map<string, Set<string>>();
  for (const device of devices) {
    if (device.station_name || !device.station_id) continue;
    const slug = device.tenant_slug ?? fallbackTenantSlug;
    if (!slug) continue;
    const ids = grouped.get(slug) ?? new Set<string>();
    ids.add(device.station_id);
    grouped.set(slug, ids);
  }
  const namesByTenant = new Map<string, Map<string, string>>();
  await Promise.all([...grouped.entries()].map(async ([slug, ids]) => {
    const stations = await getTenantDatabase(slug).query<{ id: string; name: string }>(
      "SELECT id, name FROM stations WHERE id = ANY($1::UUID[])",
      [[...ids]],
    );
    namesByTenant.set(slug, new Map(stations.rows.map((station) => [station.id, station.name])));
  }));
  return devices.map((device) => {
    const slug = device.tenant_slug ?? fallbackTenantSlug ?? "";
    const station_name = device.station_name || (
      device.station_id ? namesByTenant.get(slug)?.get(device.station_id) ?? "" : ""
    );
    if (device.tenant_slug) {
      const safeDevice = { ...device, station_name };
      delete safeDevice.tenant_slug;
      return { ...safeDevice, station_name };
    }
    return { ...device, station_name };
  });
}

export async function GET(request: Request) {
  const context = await requireTenantApiContext(request, "workspace:read");
  if (context instanceof Response) return context;
  const canViewOrganization = ["tenant_owner", "admin"].includes(context.user.tenantRole)
    && !context.stationAssignment;
  const canViewStation = Boolean(context.stationAssignment)
    && ["tenant_owner", "admin", "manager", "station_agent"].includes(context.user.tenantRole);
  if (context.user.systemRole !== "super_admin" && !canViewOrganization && !canViewStation) {
    return apiJson({ error: "Organization administrator or station manager access is required to view devices." }, 403);
  }
  try {
    if (context.user.systemRole === "super_admin") {
      const all = await getMasterDatabase().query(
        `SELECT presence.id, presence.tenant_id, tenant.name AS tenant_name,
                tenant.slug AS tenant_slug,
                presence.user_id, user_account.full_name, user_account.email,
                presence.station_id, presence.station_name, presence.client_kind, presence.device_name,
                presence.app_version, presence.connected_at, presence.last_seen_at,
                presence.disconnected_at, presence.disconnected_at IS NULL AS socket_connected
         FROM device_presence presence
         JOIN tenants tenant ON tenant.id = presence.tenant_id
         JOIN platform_users user_account ON user_account.id = presence.user_id
         WHERE presence.last_seen_at > NOW() - INTERVAL '5 minutes'
         ORDER BY presence.disconnected_at NULLS FIRST, presence.last_seen_at DESC
         LIMIT 1000`,
      );
      return apiJson({ devices: await addMissingStationNames(all.rows), scope: "platform" });
    }

    const result = await getMasterDatabase().query(
      `SELECT presence.id, presence.tenant_id, tenant.name AS tenant_name,
              presence.user_id, user_account.full_name, user_account.email,
              presence.station_id, presence.station_name, presence.client_kind, presence.device_name,
              presence.app_version, presence.connected_at, presence.last_seen_at,
              presence.disconnected_at, presence.disconnected_at IS NULL AS socket_connected
       FROM device_presence presence
       JOIN tenants tenant ON tenant.id = presence.tenant_id
       JOIN platform_users user_account ON user_account.id = presence.user_id
       JOIN tenant_memberships membership
         ON membership.tenant_id = presence.tenant_id AND membership.user_id = presence.user_id
       WHERE presence.tenant_id = $1
         AND membership.status = 'active'
         AND presence.last_seen_at > NOW() - INTERVAL '5 minutes'
         AND ($2::UUID IS NULL OR presence.station_id = $2)
       ORDER BY presence.disconnected_at NULLS FIRST, presence.last_seen_at DESC
       LIMIT 500`,
      [context.user.tenantId, context.stationAssignment?.id ?? null],
    );
    return apiJson({
      devices: await addMissingStationNames(result.rows, context.user.tenantSlug),
      scope: context.stationAssignment ? "station" : "organization",
    });
  } catch (error) {
    console.error("Device presence could not be loaded:", error instanceof Error ? error.name : "Unknown error");
    return apiJson({ error: "Connected devices could not be loaded." }, 500);
  }
}
