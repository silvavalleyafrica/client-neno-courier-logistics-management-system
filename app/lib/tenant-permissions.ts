import {
  defaultRolePermissions,
  defaultRoleWritePermissions,
  moduleByKey,
  moduleByTitle,
  moduleGroups,
  modules,
} from "@/app/data/module-catalog";
import type { AuthenticatedUser } from "./auth";

export const tenantActions = ["view", "create", "update", "delete"] as const;
export type TenantAction = (typeof tenantActions)[number];
export type TenantPermissionMap = Record<string, TenantAction[]>;

const viewOnlyResourceGroups = new Set([
  "workspace",
  "reports-analytics",
  "integrations",
  "administration",
  "customer-portal",
]);
const stationLevelResourceTitles = new Set([
  "Command Centre",
  "Business Intelligence",
  "Connected Devices",
  "Shipments & Consignments",
  "Dispatch & Manifests",
  "Receivable",
  "Collection",
  "Inter-Station Transfers",
  "Deliveries",
  "Exceptions & Claims",
  "Returns Management",
  "Public Shipment Tracking",
  "All Stations",
  "Station Overview",
  "Station Staff",
  "Station Cashbook",
  "Station Expenses",
  "Station Inventory",
  "Station Reconciliation",
  "Station Performance",
  "Vehicles",
  "Station Stock",
]);
const stationLevelViewOnlyTitles = new Set([
  "Command Centre",
  "Business Intelligence",
  "Connected Devices",
  "Public Shipment Tracking",
  "Station Overview",
  "Station Performance",
  "Vehicles",
  "Station Stock",
]);
const stationLevelViewAndUpdateTitles = new Set(["All Stations"]);
const stationLevelResourceKeys = new Set(
  modules
    .filter((module) => stationLevelResourceTitles.has(module.title))
    .map((module) => module.key),
);
const stationLevelViewOnlyKeys = new Set(
  modules
    .filter((module) => stationLevelViewOnlyTitles.has(module.title))
    .map((module) => module.key),
);
const stationLevelViewAndUpdateKeys = new Set(
  modules
    .filter((module) => stationLevelViewAndUpdateTitles.has(module.title))
    .map((module) => module.key),
);

export const tenantResourceCatalog: Array<{
  key: string;
  title: string;
  groupKey: string;
  actions: TenantAction[];
}> = modules.map(({ key, title, groupKey }) => ({
  key,
  title,
  groupKey,
  actions: viewOnlyResourceGroups.has(groupKey) ? ["view"] : [...tenantActions],
}));

const resourceForRoute: Array<[RegExp, string]> = [
  [/^\/api\/tenant\/shipments(?:\/|$)/, "Shipments & Consignments"],
  [/^\/api\/tenant\/manifests(?:\/|$)/, "Dispatch & Manifests"],
  [/^\/api\/tenant\/deliveries(?:\/|$)/, "Deliveries"],
  [/^\/api\/tenant\/finance(?:\/|$)/, "Financial Overview"],
  [/^\/api\/tenant\/stations(?:\/|$)/, "All Stations"],
  [/^\/api\/tenant\/notifications(?:\/|$)/, "Notification Settings"],
  [/^\/api\/tenant\/support\/tickets(?:\/|$)/, "Complaints & Support"],
  [/^\/api\/tenant\/presence(?:\/|$)/, "Connected Devices"],
  [/^\/api\/tenant\/employees(?:\/|$)/, "Employees"],
  [/^\/api\/tenant\/quotations(?:\/|$)/, "Quotations"],
];

export function normalizeTenantPermissionMap(value: unknown): TenantPermissionMap | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "object" || Array.isArray(value)) return {};
  const validKeys = new Set(modules.map((module) => module.key));
  const result: TenantPermissionMap = {};
  for (const [resource, valueActions] of Object.entries(value).sort(([left], [right]) => left.localeCompare(right))) {
    if (!validKeys.has(resource) || !Array.isArray(valueActions)) continue;
    result[resource] = tenantActions.filter((action) => valueActions.includes(action));
  }
  return result;
}

export function isOrganizationAdministrator(user: AuthenticatedUser) {
  return user.systemRole === "super_admin"
    || user.tenantRole === "tenant_owner"
    || (user.tenantRole === "admin" && user.stationScope !== "station" && !user.stationId);
}

export function isStationLevelUser(user: AuthenticatedUser) {
  if (isOrganizationAdministrator(user) || user.stationScope === "headquarters") return false;
  return user.stationScope === "station"
    || Boolean(user.stationId)
    || (user.tenantRole === "station_agent" && user.stationScope !== "headquarters");
}

export function hasTenantModulePermission(
  user: AuthenticatedUser,
  moduleKey: string,
  action: TenantAction,
) {
  const module = moduleByKey.get(moduleKey);
  if (!module) return false;
  if (user.systemRole === "super_admin") return true;

  const stationLevel = isStationLevelUser(user);
  if (stationLevel && !tenantResourceActionsForScope(module.key, true).includes(action)) {
    return false;
  }
  if (user.tenantRole === "admin" && stationLevel) return true;
  if (isOrganizationAdministrator(user)) return true;
  if (user.permissionMap !== null) {
    return user.permissionMap[module.key]?.includes(action) ?? false;
  }

  const role = user.tenantRole === "manager"
    ? "Operations Manager"
    : user.tenantRole === "operations"
      ? "Operations Officer"
      : user.tenantRole === "finance"
        ? "Finance Officer"
        : user.tenantRole === "station_agent"
          ? "Station Manager"
          : user.tenantRole === "rider"
            ? "Rider"
            : user.tenantRole === "driver"
              ? "Driver"
              : user.tenantRole === "viewer"
                ? "Auditor"
                : "Operations Officer";
  const roleGroups = action === "view"
    ? defaultRolePermissions[role] ?? []
    : defaultRoleWritePermissions[role] ?? [];
  return roleGroups.includes(module.groupKey);
}

export function firstAccessibleTenantModule(user: AuthenticatedUser) {
  for (const group of moduleGroups) {
    if (group.standalone || (group.key === "driver-workspace" && user.tenantRole !== "driver")) {
      continue;
    }
    for (const title of group.items) {
      const module = modules.find((entry) => entry.groupKey === group.key && entry.title === title);
      if (module && hasTenantModulePermission(user, module.key, "view")) return module;
    }
  }
  return null;
}

export function tenantResourceActionsForScope(resourceKey: string, stationLevel: boolean) {
  const resource = tenantResourceCatalog.find((item) => item.key === resourceKey);
  if (!resource) return [];
  if (!stationLevel) return resource.actions;
  if (!stationLevelResourceKeys.has(resourceKey)) return [];
  if (stationLevelViewOnlyKeys.has(resourceKey)) return ["view"] as TenantAction[];
  if (stationLevelViewAndUpdateKeys.has(resourceKey)) return ["view", "update"] as TenantAction[];
  return resource.actions;
}

export function hasResourceAction(
  user: AuthenticatedUser,
  resourceKey: string,
  action: TenantAction,
) {
  if (user.systemRole === "super_admin" || user.tenantRole === "tenant_owner"
    || (user.tenantRole === "admin" && user.stationScope !== "station" && !user.stationId)) {
    return true;
  }
  const stationLevel = isStationLevelUser(user);
  if (stationLevel && !tenantResourceActionsForScope(resourceKey, true).includes(action)) {
    return false;
  }
  if (user.tenantRole === "admin" && stationLevel) return true;
  if (user.permissionMap !== null) {
    return user.permissionMap[resourceKey]?.includes(action) ?? false;
  }
  return null;
}

export function actionForRequest(request: Request): TenantAction {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD") return "view";
  if (method === "DELETE") return "delete";
  if (method === "PUT" || method === "PATCH") return "update";
  const pathname = new URL(request.url).pathname;
  if (/\/(dispatch|receive|collect|complete|retry|invoice|invite-driver)(?:\/|$)/i.test(pathname)) {
    return "update";
  }
  return "create";
}

export async function resourceForRequest(
  request: Request,
  database: { query: <T>(text: string, values?: unknown[]) => Promise<{ rows: T[] }> },
) {
  const pathname = new URL(request.url).pathname;
  if (pathname === "/api/tenant/finance" && request.method !== "GET") {
    try {
      const body = await request.clone().json() as { type?: unknown };
      const title = body.type === "Income" ? "Income" : body.type === "Expense" ? "Expenses" : null;
      return title ? moduleByTitle.get(title)?.key ?? null : null;
    } catch {
      return null;
    }
  }
  if (/^\/api\/tenant\/modules(?:\/|$)/.test(pathname)) {
    const recordId = pathname.match(/^\/api\/tenant\/modules\/([^/]+)$/)?.[1];
    if (recordId) {
      if (recordId.startsWith("vehicle-")) return moduleByTitle.get("Vehicles")?.key ?? null;
      const record = await database.query<{ module_key: string }>(
        "SELECT module_key FROM module_records WHERE id = $1",
        [decodeURIComponent(recordId)],
      );
      return record.rows[0]?.module_key ?? null;
    }
    if (request.method !== "GET") {
      try {
        const body = await request.clone().json() as { moduleKey?: unknown };
        if (typeof body.moduleKey === "string") return body.moduleKey;
      } catch {
        return null;
      }
    }
    const key = new URL(request.url).searchParams.get("moduleKey");
    return key;
  }
  const route = resourceForRoute.find(([pattern]) => pattern.test(pathname));
  return route ? moduleByTitle.get(route[1])?.key ?? null : null;
}
