import { readdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { createHash } from "node:crypto";
import pg from "pg";

const { Pool } = pg;
const masterEnvKey = "DATABASE_MASTER_COURIER_SILVAVALLEY_SYSTEMS";
const tenantDirectory = join(process.cwd(), "db", "migrations", "tenant");
const masterDirectory = join(process.cwd(), "db", "migrations", "master");
const tenantEnvKeyPattern = /^DATABASE_TENANT_[A-Z0-9_]+_URL$/;

function expectedTenantEnvKey(slug) {
  if (slug === "neno-courier") return "DATABASE_NENO_COURIER_URL";
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new Error(`Tenant slug "${slug}" cannot be mapped to a database environment key.`);
  }
  return `DATABASE_TENANT_${slug.toUpperCase().replace(/-/g, "_")}_URL`;
}

function databaseIdentity(connectionString) {
  const url = new URL(connectionString);
  return `${url.protocol}//${url.hostname}:${url.port || "5432"}${url.pathname}`;
}

function tenantLockId(slug) {
  const digest = createHash("sha256").update(slug).digest();
  return digest.readInt32BE(0) & 0x7fffffff;
}

function configuredTenantsAreIsolated(tenants) {
  const seen = new Map();
  for (const [envKey, configuredUrl] of Object.entries(process.env)) {
    if (
      envKey !== masterEnvKey
      && envKey !== "DATABASE_NENO_COURIER_URL"
      && !tenantEnvKeyPattern.test(envKey)
    ) {
      continue;
    }
    if (!configuredUrl) continue;
    const identity = databaseIdentity(configuredUrl);
    const firstKey = seen.get(identity);
    if (firstKey) {
      throw new Error(`Database isolation check failed: ${envKey} points to the same database as ${firstKey}.`);
    }
    seen.set(identity, envKey);
  }

  for (const tenant of tenants) {
    const expectedKey = expectedTenantEnvKey(tenant.slug);
    if (tenant.database_env_key !== expectedKey) {
      throw new Error(`Tenant "${tenant.slug}" must use database environment key ${expectedKey}.`);
    }
  }
  return true;
}

async function migrateDatabase({ name, envKey, directory, lockId }) {
  const configuredUrl = process.env[envKey];
  if (!configuredUrl) {
    throw new Error(`Missing required environment variable ${envKey}.`);
  }
  const connectionUrl = new URL(configuredUrl);
  if (!["postgres:", "postgresql:"].includes(connectionUrl.protocol)) {
    throw new Error(`${envKey} must be a PostgreSQL connection URL.`);
  }
  if (connectionUrl.searchParams.get("sslmode") === "require") {
    connectionUrl.searchParams.set("sslmode", "verify-full");
  }

  const pool = new Pool({
    connectionString: connectionUrl.toString(),
    max: 1,
    connectionTimeoutMillis: 10000,
    application_name: "neno-courier-migrations",
  });
  let client;

  try {
    client = await pool.connect();
    await client.query("SELECT pg_advisory_lock($1)", [lockId]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    const files = (await readdir(directory))
      .filter((file) => file.endsWith(".sql"))
      .sort();

    for (const file of files) {
      const version = basename(file, ".sql");
      const existing = await client.query(
        "SELECT 1 FROM schema_migrations WHERE version = $1",
        [version],
      );
      if (existing.rowCount) {
        console.log(`${name}: ${version} already applied`);
        continue;
      }

      const sql = await readFile(join(directory, file), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          "INSERT INTO schema_migrations (version) VALUES ($1)",
          [version],
        );
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
      console.log(`${name}: applied ${version}`);
    }

    await client.query("SELECT pg_advisory_unlock($1)", [lockId]);
  } finally {
    if (client) client.release();
    await pool.end();
  }
}

try {
  configuredTenantsAreIsolated([]);
  await migrateDatabase({
    name: "master",
    envKey: masterEnvKey,
    directory: masterDirectory,
    lockId: 73420101,
  });

  const masterUrl = process.env[masterEnvKey];
  if (!masterUrl) throw new Error(`Missing required environment variable ${masterEnvKey}.`);
  const masterConnectionUrl = new URL(masterUrl);
  if (masterConnectionUrl.searchParams.get("sslmode") === "require") {
    masterConnectionUrl.searchParams.set("sslmode", "verify-full");
  }
  const masterPool = new Pool({ connectionString: masterConnectionUrl.toString(), max: 1, connectionTimeoutMillis: 10000 });
  let tenants;
  try {
    const result = await masterPool.query(
      "SELECT slug, name, database_env_key FROM tenants ORDER BY created_at",
    );
    tenants = result.rows;
  } finally {
    await masterPool.end();
  }

  configuredTenantsAreIsolated(tenants);
  for (const tenant of tenants) {
    if (!process.env[tenant.database_env_key]) {
      if (tenant.slug === "neno-courier") {
        throw new Error(`Missing required environment variable ${tenant.database_env_key}.`);
      }
      console.log(`${tenant.name}: skipped (dedicated database ${tenant.database_env_key} is not configured)`);
      continue;
    }
    await migrateDatabase({
      name: `${tenant.name} tenant`,
      envKey: tenant.database_env_key,
      directory: tenantDirectory,
      lockId: tenantLockId(tenant.slug),
    });
  }
} catch (error) {
  console.error("Migration failed:", error instanceof Error ? error.message : "Unknown error");
  process.exitCode = 1;
}
