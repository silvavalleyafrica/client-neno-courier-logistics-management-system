import { getCurrentUser, type AuthenticatedUser } from "./auth";
import { getTenantDatabase } from "./database";
import type { Pool, PoolClient } from "pg";
import { moduleByTitle } from "@/app/data/module-catalog";
import {
  actionForRequest,
  hasResourceAction,
  isStationLevelUser,
  resourceForRequest,
  tenantResourceActionsForScope,
} from "./tenant-permissions";

export type TenantPermission =
  | "workspace:read"
  | "shipments:write"
  | "stations:write"
  | "manifests:write"
  | "deliveries:write"
  | "finance:read"
  | "finance:write"
  | "notifications:write"
  | "modules:write";

export type TenantApiContext = {
  user: AuthenticatedUser;
  database: ReturnType<typeof getTenantDatabase>;
  stationAssignment: TenantStationAssignment | null;
  stationAssignmentError: string | null;
};

export type TenantStationAssignment = {
  id: string;
  name: string;
};

export class TenantApiError extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message);
    this.name = "TenantApiError";
  }
}

const elevatedRoles = new Set(["tenant_owner", "admin"]);
const rolePermissions: Record<string, Set<TenantPermission>> = {
  manager: new Set<TenantPermission>([
    "workspace:read",
    "shipments:write",
    "stations:write",
    "manifests:write",
    "deliveries:write",
    "finance:read",
    "finance:write",
    "notifications:write",
    "modules:write",
  ]),
  operations: new Set<TenantPermission>([
    "workspace:read",
    "shipments:write",
    "stations:write",
    "manifests:write",
    "deliveries:write",
    "notifications:write",
    "modules:write",
  ]),
  finance: new Set<TenantPermission>([
    "workspace:read",
    "finance:read",
    "finance:write",
    "modules:write",
  ]),
  station_agent: new Set<TenantPermission>([
    "workspace:read",
    "shipments:write",
    "manifests:write",
    "notifications:write",
  ]),
  rider: new Set<TenantPermission>([
    "workspace:read",
    "deliveries:write",
    "notifications:write",
  ]),
  driver: new Set<TenantPermission>([
    "workspace:read",
    "manifests:write",
  ]),
  viewer: new Set<TenantPermission>(["workspace:read", "finance:read"]),
};

export function hasTenantPermission(
  user: AuthenticatedUser,
  permission: TenantPermission,
) {
  if (user.systemRole === "super_admin" || elevatedRoles.has(user.tenantRole)) {
    return true;
  }
  if (user.permissionMap !== null) {
    if (permission === "workspace:read") return true;
    if (permission === "notifications:write" && isStationLevelUser(user)) return true;
    if (permission === "finance:read") {
      return ["Financial Overview", "Income", "Expenses"].some((title) => {
        const resource = moduleByTitle.get(title)?.key;
        return resource ? user.permissionMap?.[resource]?.includes("view") : false;
      });
    }
    const resourceByPermission: Partial<Record<TenantPermission, string>> = {
      "shipments:write": "Shipments & Consignments",
      "stations:write": "All Stations",
      "manifests:write": "Dispatch & Manifests",
      "deliveries:write": "Deliveries",
      "finance:write": "Financial Overview",
      "notifications:write": "Notification Settings",
    };
    const title = resourceByPermission[permission];
    const resource = title ? moduleByTitle.get(title)?.key : undefined;
    const writeActions = ["create", "update", "delete"] as const;
    return resource
      ? writeActions.some((action) => user.permissionMap?.[resource]?.includes(action))
      : false;
  }
  return rolePermissions[user.tenantRole]?.has(permission) ?? false;
}

export function apiJson(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function requireTenantApiContext(
  request: Request,
  permission: TenantPermission,
): Promise<TenantApiContext | Response> {
  const user = await getCurrentUser();
  if (!user) return apiJson({ error: "Authentication required." }, 401);
  if (user.tenantStatus !== "active" || user.membershipStatus !== "active") {
    return apiJson({ error: "This tenant workspace is not active." }, 403);
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    const origin = request.headers.get("origin");
    if (origin) {
      const requestOrigin = new URL(request.url);
      const host = request.headers.get("host");
      if (host) requestOrigin.host = host;

      let providedOrigin: URL;
      try {
        providedOrigin = new URL(origin);
      } catch {
        return apiJson({ error: "Cross-origin requests are not allowed." }, 403);
      }
      if (providedOrigin.origin !== requestOrigin.origin) {
        return apiJson({ error: "Cross-origin requests are not allowed." }, 403);
      }
    }
  }

  const database = getTenantDatabase(user.tenantSlug);
  const isMobileEndpoint = new URL(request.url).pathname.startsWith("/api/mobile/v1/");
  const isStationNotificationReadRequest = isStationLevelUser(user)
    && request.method === "PATCH"
    && new URL(request.url).pathname === "/api/tenant/notifications";
  if (user.permissionMap === null) {
    if (!hasTenantPermission(user, permission)) {
      return apiJson({ error: "You do not have permission to perform this action." }, 403);
    }
    if (!isMobileEndpoint && isStationLevelUser(user)
      && new URL(request.url).pathname !== "/api/tenant/workspace"
      && !isStationNotificationReadRequest) {
      const resource = await resourceForRequest(request, database);
      if (!resource || !tenantResourceActionsForScope(resource, true).includes(actionForRequest(request))) {
        return apiJson({ error: "You do not have permission to perform this action." }, 403);
      }
    }
  } else if (isMobileEndpoint) {
    if (permission !== "workspace:read" && !hasTenantPermission(user, permission)) {
      return apiJson({ error: "You do not have permission to perform this action." }, 403);
    }
  } else if (new URL(request.url).pathname !== "/api/tenant/workspace") {
    const resource = await resourceForRequest(request, database);
    let action = actionForRequest(request);
    if (request.method === "POST"
      && new URL(request.url).pathname === "/api/tenant/modules"
      && resource === moduleByTitle.get("Employees")?.key) {
      try {
        const body = await request.clone().json() as {
          fields?: { email?: unknown };
        };
        if (typeof body.fields?.email === "string") {
          const existing = await database.query<{ id: string }>(
            `SELECT id FROM module_records
             WHERE module_key = $1 AND created_by_user_id = $2
               AND LOWER(fields->>'email') = LOWER($3)
             LIMIT 1`,
            [resource, user.id, body.fields.email.trim()],
          );
          if (existing.rows[0]) action = "update";
        }
      } catch {
        return apiJson({ error: "The request body must contain valid JSON." }, 400);
      }
    }
    const resourcePermission = resource
      ? hasResourceAction(user, resource, action)
      : false;
    if (resourcePermission !== true && !isStationNotificationReadRequest) {
      return apiJson({ error: "You do not have permission to perform this action." }, 403);
    }
  }
  let stationAssignment: TenantStationAssignment | null = null;
  let stationAssignmentError: string | null = null;

  if (user.stationId) {
    const assignedStation = await database.query<TenantStationAssignment>(
      `SELECT id, name FROM stations WHERE id = $1 AND status <> 'closed'`,
      [user.stationId],
    );
    if (assignedStation.rows[0]) stationAssignment = assignedStation.rows[0];
    else stationAssignmentError = "This account's assigned station is unavailable. Ask an administrator to correct the assignment.";
  } else if (user.tenantRole === "station_agent" && user.stationScope !== "headquarters") {
    const assignments = await database.query<TenantStationAssignment>(
      `SELECT station.id, station.name
       FROM station_staff staff
       JOIN stations station ON station.id = staff.station_id
       WHERE staff.platform_user_id = $1 AND staff.status = 'active'
       ORDER BY station.name`,
      [user.id],
    );
    if (assignments.rows.length === 1) {
      stationAssignment = assignments.rows[0];
    } else if (assignments.rows.length > 1) {
      stationAssignmentError = "This account is assigned to more than one station. Ask an administrator to correct the assignment.";
    }
  }
  if (user.stationScope === "station" && !user.stationId) {
    stationAssignmentError = "This account is configured for station scope but has no station assigned. Ask an administrator to correct the assignment.";
    return apiJson({ error: stationAssignmentError }, 403);
  }
  if (user.stationId && !stationAssignment) {
    return apiJson({ error: stationAssignmentError ?? "Your assigned station is unavailable." }, 403);
  }
  if (user.tenantRole === "station_agent" && user.stationScope !== "headquarters" && !stationAssignment) {
    return apiJson({
      error: stationAssignmentError
        ?? "This station-scoped account must be assigned to one station before workspace access is available.",
    }, 403);
  }

  return { user, database, stationAssignment, stationAssignmentError };
}

export async function readJsonBody(request: Request, maximumBytes = 1_000_000) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > maximumBytes) {
    return { error: apiJson({ error: "Request body is too large." }, 413) } as const;
  }

  try {
    const value: unknown = await request.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return { error: apiJson({ error: "A JSON object is required." }, 400) } as const;
    }
    return { value: value as Record<string, unknown> } as const;
  } catch {
    return { error: apiJson({ error: "The request body must contain valid JSON." }, 400) } as const;
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function withTenantTransaction<T>(
  database: Pool,
  operation: (client: PoolClient) => Promise<T>,
) {
  const client = await database.connect();
  try {
    await client.query("BEGIN");
    const result = await operation(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export function requiredText(
  value: unknown,
  label: string,
  maximumLength = 500,
) {
  if (typeof value !== "string") {
    throw new TenantApiError(`${label} is required.`);
  }
  const result = value.trim();
  if (!result || result.length > maximumLength) {
    throw new TenantApiError(`${label} must contain 1 to ${maximumLength} characters.`);
  }
  return result;
}

export function optionalText(value: unknown, maximumLength = 2000) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || value.trim().length > maximumLength) {
    throw new TenantApiError(`Text fields cannot exceed ${maximumLength} characters.`);
  }
  return value.trim() || null;
}

export function positiveAmount(value: unknown, label: string, allowZero = false) {
  const amount = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(amount) || (allowZero ? amount < 0 : amount <= 0)) {
    throw new TenantApiError(`${label} must be a valid ${allowZero ? "non-negative" : "positive"} amount.`);
  }
  return Math.round(amount * 100) / 100;
}

export function handleApiError(error: unknown) {
  if (error instanceof TenantApiError) {
    return apiJson({ error: error.message }, error.status);
  }
  console.error("Tenant API request failed.", error instanceof Error ? error.name : "Unknown error");
  return apiJson({ error: "The request could not be completed." }, 500);
}
