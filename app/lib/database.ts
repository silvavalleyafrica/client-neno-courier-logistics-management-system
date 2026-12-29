import { Pool } from "pg";

declare global {
  var nenoDatabasePools: Map<string, Pool> | undefined;
}

const tenantMigrationVersions = [
  "001_logistics",
  "002_operational_support",
  "003_vehicle_driver_details",
  "004_vehicle_employee_driver",
  "005_inventory_ledger",
  "006_employee_email_unique",
  "007_mobile_station_scans",
  "008_external_api_keys",
];

function databaseIdentity(connectionString: string) {
  const url = new URL(connectionString);
  return `${url.protocol}//${url.hostname}:${url.port || "5432"}${url.pathname}`;
}

export function tenantDatabaseEnvKey(slug: string) {
  if (slug === "neno-courier") return "DATABASE_NENO_COURIER_URL";
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new Error("Tenant slug is not valid for database routing.");
  }
  return `DATABASE_TENANT_${slug.toUpperCase().replace(/-/g, "_")}_URL`;
}

function tenantDatabaseUrlIsShared(envKey: string, configuredUrl: string) {
  const identity = databaseIdentity(configuredUrl);
  const tenantDatabaseKeyPattern = /^DATABASE_(?:MASTER_COURIER_SILVAVALLEY_SYSTEMS|NENO_COURIER|TENANT_[A-Z0-9_]+)$/;

  for (const [otherKey, otherUrl] of Object.entries(process.env)) {
    if (
      otherKey === envKey
      || !tenantDatabaseKeyPattern.test(otherKey)
      || !otherUrl
    ) {
      continue;
    }
    if (databaseIdentity(otherUrl) === identity) {
      return otherKey;
    }
  }
  return null;
}

function getDatabasePool(envKey: string) {
  const configuredUrl = process.env[envKey];
  if (!configuredUrl) {
    throw new Error(`Missing required environment variable ${envKey}.`);
  }
  const connectionUrl = new URL(configuredUrl);
  if (!["postgres:", "postgresql:"].includes(connectionUrl.protocol)) {
    throw new Error(`Environment variable ${envKey} must be a PostgreSQL connection URL.`);
  }
  if (connectionUrl.searchParams.get("sslmode") === "require") {
    connectionUrl.searchParams.set("sslmode", "verify-full");
  }

  const pools = globalThis.nenoDatabasePools ?? new Map<string, Pool>();
  globalThis.nenoDatabasePools = pools;
  const existing = pools.get(envKey);
  if (existing) return existing;

  const pool = new Pool({
    connectionString: connectionUrl.toString(),
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    application_name: "neno-courier",
  });
  pool.on("error", (error: Error) => {
    console.error("Unexpected idle database connection error:", error.message);
  });
  pools.set(envKey, pool);
  return pool;
}

export function getMasterDatabase() {
  return getDatabasePool("DATABASE_MASTER_COURIER_SILVAVALLEY_SYSTEMS");
}

export function getTenantDatabase(slug: string) {
  const envKey = tenantDatabaseEnvKey(slug);
  const configuredUrl = process.env[envKey];
  if (!configuredUrl) {
    throw new Error(`Missing required environment variable ${envKey}.`);
  }
  const sharedWith = tenantDatabaseUrlIsShared(envKey, configuredUrl);
  if (sharedWith) {
    throw new Error(`Tenant database configuration ${envKey} must not share a database with ${sharedWith}.`);
  }
  return getDatabasePool(envKey);
}

export type TenantDatabaseReadiness = {
  configured: boolean;
  ready: boolean;
  reason: "not_configured" | "database_shared" | "unreachable" | "migrations_pending" | null;
};

export async function checkTenantDatabaseReadiness(slug: string): Promise<TenantDatabaseReadiness> {
  const envKey = tenantDatabaseEnvKey(slug);
  const configuredUrl = process.env[envKey];
  if (!configuredUrl) {
    return { configured: false, ready: false, reason: "not_configured" };
  }

  const sharedWith = tenantDatabaseUrlIsShared(envKey, configuredUrl);
  if (sharedWith) {
    return { configured: true, ready: false, reason: "database_shared" };
  }

  let versions: string[];
  try {
    const result = await getDatabasePool(envKey).query<{ version: string }>(
      "SELECT version FROM schema_migrations WHERE version = ANY($1::text[])",
      [tenantMigrationVersions],
    );
    versions = result.rows.map((row) => row.version);
  } catch (error) {
    console.error(
      `Could not verify tenant database readiness for ${slug}:`,
      error instanceof Error ? error.message : "Unknown database error",
    );
    return { configured: true, ready: false, reason: "unreachable" };
  }

  const ready = tenantMigrationVersions.every((version) => versions.includes(version));
  return {
    configured: true,
    ready,
    reason: ready ? null : "migrations_pending",
  };
}
