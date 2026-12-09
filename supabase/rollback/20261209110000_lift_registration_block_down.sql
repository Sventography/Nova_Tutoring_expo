-- Down script for 20261209110000_lift_registration_block.sql. NOT a migration.
-- Re-blocks every signup unless app_metadata.nova_registration_eligible = true.
begin;
drop trigger if exists nova_require_registration_eligibility on auth.users;
create trigger nova_require_registration_eligibility before insert on auth.users
  for each row execute function public.nova_require_registration_eligibility();
delete from supabase_migrations.schema_migrations where version = '20261209110000';
commit;
