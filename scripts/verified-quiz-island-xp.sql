-- Isolated staging only. Production requires migrating legacy non-quiz XP writers.
-- Apply after the verified quiz bank, Daily Quests and both wallet operations.
begin;
alter table public.profiles add column if not exists island_xp bigint default 0;
alter table public.profiles add column if not exists island_level integer default 1;
grant update(island_xp,island_level,updated_at) on public.profiles to service_role;
revoke trigger on public.profiles from public,anon,authenticated;
create or replace function public.nova_protect_quiz_island_xp()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if current_user in ('anon','authenticated') then
  if TG_OP='UPDATE' then
   if new.island_xp is distinct from old.island_xp or new.island_level is distinct from old.island_level then
    raise exception 'Island progress requires a verified operation' using errcode='42501';
   end if;
  elsif coalesce(new.island_xp,0)<>0 or coalesce(new.island_level,1)<>1 then
   raise exception 'Island progress requires a verified operation' using errcode='42501';
  end if;
 end if;
 return new;
end; $$;
revoke all on function public.nova_protect_quiz_island_xp() from public,anon,authenticated;
drop trigger if exists nova_protect_quiz_island_xp on public.profiles;
create trigger nova_protect_quiz_island_xp before insert or update on public.profiles
 for each row execute function public.nova_protect_quiz_island_xp();

create table if not exists public.nova_quiz_island_xp (
 attempt_id uuid primary key references public.nova_verified_quiz_attempts(id) on delete cascade,
 xp integer not null check(xp between 0 and 90)
);
alter table public.nova_quiz_island_xp enable row level security;
revoke all on public.nova_quiz_island_xp from public,anon,authenticated;
grant select, insert, update on public.nova_quiz_island_xp to service_role;
do $$ begin
 if to_regprocedure('public.nova_quiz_answer_before_island(uuid,uuid,uuid,integer)') is null then
  alter function public.nova_claim_quiz_reward(uuid,uuid,uuid,integer) rename to nova_quiz_answer_before_island;
 end if;
 if to_regprocedure('public.nova_quiz_current_before_island(uuid,uuid)') is null then
  alter function public.nova_quiz_current(uuid,uuid) rename to nova_quiz_current_before_island;
 end if;
end $$;

create or replace function public.nova_quiz_current(p_user_id uuid,p_attempt_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare reply jsonb;
begin
 reply:=public.nova_quiz_current_before_island(p_user_id,p_attempt_id);
 if reply->>'status' in ('question','complete') then
  return reply||jsonb_build_object('island_quiz_xp',coalesce((select x.xp from public.nova_quiz_island_xp x where x.attempt_id=p_attempt_id),0));
 end if;
 return reply;
end; $$;

create or replace function public.nova_claim_quiz_reward(p_user_id uuid,p_attempt_id uuid,p_question_id uuid,p_choice integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare reply jsonb; xp bigint; island_level_value integer; threshold bigint; earned integer:=0; correct integer; total integer;
begin
 select coalesce(island_xp,0),coalesce(island_level,1) into xp,island_level_value
 from public.profiles where id=p_user_id for update;
 if not found then return jsonb_build_object('status','unavailable'); end if;
 reply:=public.nova_quiz_answer_before_island(p_user_id,p_attempt_id,p_question_id,p_choice);
 if reply->>'status' not in ('answered','duplicate') then return reply; end if;
 if reply->>'status'='answered' then
  if (reply->>'correct')::boolean then earned:=2; end if;
  if reply->'next'->>'status'='complete' then
   correct:=(reply->'next'->>'correct_count')::integer;
   earned:=earned+2*correct+case when correct=20 then 10 when correct>=18 then 6 when correct>=16 then 4 else 0 end;
  end if;
  if earned>0 then
   threshold:=150::bigint + (island_level_value::bigint-1)*50;
   if island_level_value<1 or xp<0 or xp>=threshold then raise exception 'Invalid saved Island progress'; end if;
   xp:=xp+earned;
   if xp>=threshold then xp:=xp-threshold; island_level_value:=island_level_value+1; end if;
   update public.profiles set island_xp=xp,island_level=island_level_value,updated_at=now() where id=p_user_id;
   insert into public.nova_quiz_island_xp(attempt_id,xp) values(p_attempt_id,earned)
    on conflict(attempt_id) do update set xp=nova_quiz_island_xp.xp+excluded.xp;
  end if;
 end if;
 select coalesce((select x.xp from public.nova_quiz_island_xp x where x.attempt_id=p_attempt_id),0) into total;
 return jsonb_set(reply,'{next}',(reply->'next')||jsonb_build_object('island_quiz_xp',total));
end; $$;
revoke all on function public.nova_quiz_current(uuid,uuid), public.nova_claim_quiz_reward(uuid,uuid,uuid,integer)
 from public,anon,authenticated;
grant execute on function public.nova_quiz_current(uuid,uuid), public.nova_claim_quiz_reward(uuid,uuid,uuid,integer) to service_role;
commit;
