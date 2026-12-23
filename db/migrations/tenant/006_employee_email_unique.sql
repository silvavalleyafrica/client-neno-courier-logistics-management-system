CREATE OR REPLACE FUNCTION enforce_employee_email_unique()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  employee_email TEXT;
BEGIN
  IF NEW.module_key <> 'employees' THEN
    RETURN NEW;
  END IF;

  employee_email := LOWER(BTRIM(COALESCE(NEW.fields->>'email', '')));
  IF employee_email = '' THEN
    RETURN NEW;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(employee_email, 0));

  IF EXISTS (
    SELECT 1
    FROM module_records existing
    WHERE existing.module_key = 'employees'
      AND LOWER(BTRIM(COALESCE(existing.fields->>'email', ''))) = employee_email
      AND existing.id <> NEW.id
  ) THEN
    RAISE EXCEPTION 'Employee email already exists'
      USING ERRCODE = '23505', CONSTRAINT = 'module_records_employee_email_unique';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS module_records_employee_email_unique ON module_records;
CREATE TRIGGER module_records_employee_email_unique
BEFORE INSERT OR UPDATE OF module_key, fields ON module_records
FOR EACH ROW
EXECUTE FUNCTION enforce_employee_email_unique();
