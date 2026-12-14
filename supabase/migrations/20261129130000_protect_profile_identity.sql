-- Keep a saved username and profile photo from being replaced by an empty
-- local value, a placeholder name, a device file URI, or an expiring signed URL.
--
-- This file is not applied by the app. Run it in the Supabase SQL editor or
-- the migration pipeline when you are ready. It does not delete photos.
-- The username repair below only fills a blank or placeholder username from
-- the account's saved signup name. A username that is already a real name
-- is left unchanged. A wiped photo cannot be restored from this migration.

begin;

alter table public.profiles
  add column if not exists avatar_key text;

comment on column public.profiles.avatar_key is
  'Storage object path inside the avatars bucket, for example <user-id>/avatar-<time>.jpg. This is the durable photo. avatar_url is only a loadable address.';

create or replace function public.profile_username_is_placeholder(value text)
returns boolean
language sql
immutable
as $$
  select value is null
    or btrim(value) = ''
    or lower(btrim(value)) in ('student', 'nova', 'nova student')
$$;

create or replace function public.profile_avatar_url_is_durable(value text)
returns boolean
language sql
immutable
as $$
  select value is not null
    and btrim(value) <> ''
    and value ~* '^https://'
    and value !~* '/storage/v1/object/sign/'
    and value !~* '[?&]token='
$$;

create or replace function public.protect_profile_identity()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    if public.profile_username_is_placeholder(new.username)
       and not public.profile_username_is_placeholder(old.username) then
      new.username := old.username;
    end if;

    if not public.profile_avatar_url_is_durable(new.avatar_url)
       and old.avatar_url is not null
       and btrim(old.avatar_url) <> '' then
      new.avatar_url := old.avatar_url;
    end if;

    if new.avatar_key is null or btrim(new.avatar_key) = '' then
      if old.avatar_key is not null and btrim(old.avatar_key) <> '' then
        new.avatar_key := old.avatar_key;
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists protect_profile_identity on public.profiles;
create trigger protect_profile_identity
  before update on public.profiles
  for each row
  execute function public.protect_profile_identity();

revoke all on function public.profile_username_is_placeholder(text) from public, anon, authenticated;
revoke all on function public.profile_avatar_url_is_durable(text) from public, anon, authenticated;
revoke all on function public.protect_profile_identity() from public, anon, authenticated;

grant insert (avatar_key), update (avatar_key) on public.profiles to authenticated;

-- Restore a placeholder username from auth metadata when that metadata still
-- has the name the person chose at signup. Real usernames are not rewritten.
update public.profiles as profile
set username = btrim(auth_user.raw_user_meta_data->>'username'),
    updated_at = now()
from auth.users as auth_user
where profile.id = auth_user.id
  and public.profile_username_is_placeholder(profile.username)
  and not public.profile_username_is_placeholder(auth_user.raw_user_meta_data->>'username');

do $$
begin
  if pg_catalog.to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public)
    values ('avatars', 'avatars', false)
    on conflict (id) do nothing;
  end if;
end
$$;

do $$
begin
  if pg_catalog.to_regclass('storage.objects') is null then
    return;
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'avatars_owner_select'
  ) then
    create policy avatars_owner_select
      on storage.objects
      for select
      to authenticated
      using (
        bucket_id = 'avatars'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'avatars_owner_insert'
  ) then
    create policy avatars_owner_insert
      on storage.objects
      for insert
      to authenticated
      with check (
        bucket_id = 'avatars'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'avatars_owner_update'
  ) then
    create policy avatars_owner_update
      on storage.objects
      for update
      to authenticated
      using (
        bucket_id = 'avatars'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      )
      with check (
        bucket_id = 'avatars'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      );
  end if;
end
$$;

commit;
