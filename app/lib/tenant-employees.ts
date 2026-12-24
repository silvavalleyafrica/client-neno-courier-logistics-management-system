import type { Pool, PoolClient } from "pg";
import { moduleByTitle } from "@/app/data/module-catalog";
import { TenantApiError, requiredText } from "./tenant-api";

export function employeeContactFields(fields: Record<string, string>) {
  const email = requiredText(fields.email, "Work email", 254).toLowerCase();
  const phone = fields.phone?.trim() ?? "";
  if (!phone && fields.platformAccess === "true") {
    throw new TenantApiError("Phone number is required.");
  }
  if (phone.length > 40) {
    throw new TenantApiError("Phone number cannot exceed 40 characters.");
  }
  const jobTitle = requiredText(fields.jobTitle, "Job title", 120);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new TenantApiError("Enter a valid work email address.");
  }
  return { email, phone, jobTitle };
}

export async function resolveEmployeeStationId(
  database: Pool | PoolClient,
  location: string,
) {
  const value = location.trim();
  if (!value) {
    throw new TenantApiError("Choose a work station or Headquarters / HQ.");
  }
  if (["hq", "headquarters", "headquarters / hq", "network-wide"].includes(value.toLowerCase())) {
    return null;
  }
  const station = await database.query<{ id: string }>(
    "SELECT id FROM stations WHERE LOWER(name) = LOWER($1) AND status <> 'closed'",
    [value],
  );
  if (!station.rows[0]) {
    throw new TenantApiError("Choose an open work station or Headquarters / HQ.");
  }
  return station.rows[0].id;
}

export async function assertUniqueEmployeeEmail(
  database: Pool | PoolClient,
  email: string,
  excludedEmployeeId?: string,
) {
  const employeesModuleKey = moduleByTitle.get("Employees")?.key;
  const duplicate = await database.query(
    `SELECT 1
     FROM module_records
     WHERE module_key = $1
       AND LOWER(fields->>'email') = LOWER($2)
       AND ($3::TEXT IS NULL OR id <> $3)
     LIMIT 1`,
    [employeesModuleKey, email, excludedEmployeeId ?? null],
  );
  if (duplicate.rows[0]) {
    throw new TenantApiError("That work email is already used by another employee.", 409);
  }
}

export async function loadActiveDriverEmployee(client: PoolClient, employeeId: string) {
  const employeesModuleKey = moduleByTitle.get("Employees")?.key;
  const result = await client.query<{
    name: string;
    status: string;
    fields: Record<string, string>;
  }>(
    `SELECT name, status, fields
     FROM module_records
     WHERE id = $1 AND module_key = $2
     FOR SHARE`,
    [employeeId, employeesModuleKey],
  );
  const employee = result.rows[0];
  if (!employee || employee.status.toLowerCase() !== "active"
    || employee.fields.department?.trim().toLowerCase() !== "driver"
    || !employee.fields.email?.trim()
    || !employee.fields.phone?.trim()) {
    throw new TenantApiError("Choose an active employee in the Driver department with a work email and phone number.");
  }
  return { name: employee.name, phone: employee.fields.phone.trim() };
}
