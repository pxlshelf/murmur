-- Jobs and operator pages use the secret key, which acts as service_role (RLS doesn't apply to it).
-- The local stack grants service_role every table by default; hosted murmur-dev doesn't (found on
-- the first deploy, 2026-12-22: every job got 403 writing job_runs). Grant it here so both match.
grant select, insert, update, delete on all tables in schema public to service_role;
alter default privileges for role postgres in schema public
  grant select, insert, update, delete on tables to service_role;
revoke update, delete on public.audit_log from service_role; -- still append-only (run_records_and_audit.sql)
