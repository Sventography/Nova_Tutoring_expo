-- Until an enrollment policy is approved, ordinary signups must not create an
-- account. Only an approved provisioning service may set raw_app_meta_data.
-- This INSERT trigger leaves existing users and password recovery untouched.
begin;

create or replace function public.nova_require_registration_eligibility()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.is_anonymous is distinct from false or
     (new.raw_app_meta_data -> 'nova_registration_eligible') is distinct from 'true'::jsonb then
    raise exception using errcode = '42501', message = 'Account creation is unavailable';
  end if;
  return new;
end;
$$;

revoke all on function public.nova_require_registration_eligibility() from public;
drop trigger if exists nova_require_registration_eligibility on auth.users;
create trigger nova_require_registration_eligibility before insert on auth.users
  for each row execute function public.nova_require_registration_eligibility();

commit;
