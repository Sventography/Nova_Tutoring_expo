begin;
create table public.nova_ai_consents (
  user_id uuid primary key references auth.users(id) on delete cascade,
  disclosure_version text not null
);
alter table public.nova_ai_consents enable row level security;
revoke all on public.nova_ai_consents from public, anon, authenticated;
grant select, insert, update, delete on public.nova_ai_consents to service_role;
commit;
