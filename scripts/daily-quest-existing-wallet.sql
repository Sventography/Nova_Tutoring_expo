-- Additive adapter for Nova's existing profiles.coins / transactions wallet.
-- Apply ONLY after comparing target schema with this reviewed legacy shape.
-- Preserves every balance, purchase and historical transaction. Does not run
-- staging wallet phases 1/2 or recreate their incompatible tables.
begin;
alter table public.transactions add column if not exists event_key text;
-- NULL historical keys stay NULL, so legacy rows require no invented receipt.
create unique index if not exists nova_wallet_transaction_event_key
 on public.transactions(event_key) where event_key is not null;
-- Close the observed direct financial writers, including historical column
-- grants; table-only REVOKE does not remove column-level permissions.
revoke insert,update,delete,truncate on public.transactions,public.purchases from public,anon,authenticated;
revoke trigger,truncate on public.profiles from public,anon,authenticated;
-- The previous text overload accepted client-asserted correctness/event IDs.
-- The verified quiz UUID overload installed separately remains service-only.
do $$
begin
 if to_regprocedure('public.nova_claim_quiz_reward(text,text,text)') is not null then
  revoke all on function public.nova_claim_quiz_reward(text,text,text) from public,anon,authenticated;
 end if;
end; $$;
do $$
declare t text; columns text;
begin
 foreach t in array array['transactions','purchases'] loop
  select string_agg(quote_ident(attname),',') into columns from pg_attribute
   where attrelid=('public.'||t)::regclass and attnum>0 and not attisdropped;
  execute format('revoke insert (%s), update (%s) on public.%I from public,anon,authenticated',columns,columns,t);
 end loop;
end; $$;

-- Preserve existing grants on username, Island XP and other profile fields.
-- Invoker trigger inspects effective database role, so service-role writes
-- and existing trusted SECURITY DEFINER writers continue to work. JWT claims
-- or request body flags cannot make an authenticated direct write trusted.
create or replace function public.nova_protect_financial_profile()
returns trigger language plpgsql security invoker set search_path='' as $$
declare n jsonb := to_jsonb(new); o jsonb;
begin
 if current_user in ('anon','authenticated') then
  if tg_op='UPDATE' then
   o := to_jsonb(old);
   if n->'coins' is distinct from o->'coins' or n->'purchases' is distinct from o->'purchases' then
    raise exception 'Server financial operation required' using errcode='42501';
   end if;
  else
   if coalesce(n->>'coins','0')::numeric <> 0 or
      coalesce(n->'purchases','null'::jsonb) not in ('null'::jsonb,'{}'::jsonb,'[]'::jsonb,'{"owned":{}}'::jsonb) then
    raise exception 'Server financial operation required' using errcode='42501';
   end if;
  end if;
 end if;
 return new;
end; $$;
revoke all on function public.nova_protect_financial_profile() from public,anon,authenticated;
drop trigger if exists nova_protect_financial_profile on public.profiles;
create trigger nova_protect_financial_profile before insert or update on public.profiles
 for each row execute function public.nova_protect_financial_profile();

-- Older clients must use authenticated server wallet operations; their direct
-- writes now fail rather than minting unverified balances or entitlements.
grant select,insert on public.transactions to service_role;
grant select on public.profiles,public.purchases to service_role;
grant update(coins,updated_at) on public.profiles to service_role;

create or replace function public.nova_wallet_record(p_user_id uuid,p_event_key text,p_kind text,p_amount bigint)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_balance bigint; v_after bigint; v_paid bigint; v_net bigint; v_old public.transactions%rowtype; v_tx uuid;
begin
 if p_user_id is null or p_event_key is null or length(p_event_key) not between 1 and 240 or
 p_kind is null or p_kind not in ('daily_login','archive_first_twenty','coin_shop','verified_quiz','verified_iap','verified_reward') or
 p_amount is null or p_amount=0 or p_amount not between -2147483647 and 2147483647 then raise exception 'Invalid wallet event'; end if;
 select coalesce(coins,0) into v_balance from public.profiles where id=p_user_id for update;
 if not found then raise exception 'Profile required'; end if;
 select * into v_old from public.transactions where event_key=p_event_key;
 if found then
  if v_old.user_id<>p_user_id or v_old.kind<>p_kind or v_old.amount<>p_amount then raise exception 'Wallet event mismatch'; end if;
  return jsonb_build_object('status','duplicate','balance',v_balance,'transaction_id',v_old.id);
 end if;
 if v_balance+p_amount<0 then return jsonb_build_object('status','insufficient','balance',v_balance); end if;
 if v_balance+p_amount>2147483647 then raise exception 'Wallet balance limit'; end if;
 insert into public.transactions(user_id,event_key,kind,amount,balance_after)
 values(p_user_id,p_event_key,p_kind,p_amount,v_balance+p_amount) returning id into v_tx;
 update public.profiles set coins=v_balance+p_amount,updated_at=now() where id=p_user_id returning coins into v_after;
 v_paid := coalesce(nullif(current_setting('nova.apple_coin_debt_paid', true), '')::bigint, 0);
 v_net := case when p_amount > 0 then greatest(p_amount - v_paid, 0) else p_amount end;
 return jsonb_build_object('status','applied','balance',v_after,'transaction_id',v_tx,'net_coins',v_net,'debt_paid',case when p_amount > 0 then least(v_paid, p_amount) else 0 end);
end; $$;
revoke all on function public.nova_wallet_record(uuid,text,text,bigint) from public,anon,authenticated;
grant execute on function public.nova_wallet_record(uuid,text,text,bigint) to service_role;
commit;
