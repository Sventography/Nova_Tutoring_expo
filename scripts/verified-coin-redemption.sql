-- Additive adapter for the existing wallet and isolated phase-2 staging wallet.
begin;
create table if not exists public.nova_wallet_catalog (
 item_id text primary key, coin_price bigint not null check(coin_price>0), enabled boolean not null default false
);
alter table public.nova_wallet_catalog add column if not exists aliases text[] not null default '{}';
alter table public.nova_wallet_catalog add column if not exists grant_ids text[] not null default '{}';
alter table public.nova_wallet_catalog add column if not exists deal boolean not null default false;
alter table public.nova_wallet_catalog enable row level security;
revoke all on public.nova_wallet_catalog from public,anon,authenticated;
grant select on public.nova_wallet_catalog to service_role;
grant select,insert on public.purchases to service_role;

create or replace function public.nova_wallet_offer(p_user_id uuid)
returns jsonb language sql security invoker set search_path='' as $$
 select coalesce((
  select jsonb_build_object('status','offer','itemId',c.item_id,'originalCoinPrice',c.coin_price,
    'discountedCoinPrice',round(c.coin_price*.75),'dateKey',timezone('America/New_York',now())::date)
  from public.nova_wallet_catalog c where c.enabled and c.deal
    and not exists(select 1 from public.purchases p where p.user_id=p_user_id and p.item_id=any(c.aliases||array[c.item_id]))
  order by md5(timezone('America/New_York',now())::date::text || ':' || c.item_id),c.item_id limit 1
 ),'{"status":"none"}'::jsonb);
$$;
revoke all on function public.nova_wallet_offer(uuid) from public,anon,authenticated;
grant execute on function public.nova_wallet_offer(uuid) to service_role;

create or replace function public.nova_wallet_buy(p_user_id uuid,p_item_id text,p_max_coins bigint)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.nova_wallet_catalog%rowtype; balance bigint; price bigint; offer jsonb; receipt jsonb; grant_id text;
begin
 if p_user_id is null or p_max_coins is null or p_max_coins not between 1 and 2147483647 then raise exception 'Invalid purchase'; end if;
 select coalesce(coins,0) into strict balance from public.profiles where id=p_user_id for update;
 select * into c from public.nova_wallet_catalog where item_id=p_item_id and enabled;
 if not found then return jsonb_build_object('status','unavailable','balance',balance); end if;
 if exists(select 1 from public.purchases where user_id=p_user_id and item_id=any(c.aliases||array[c.item_id])) then
  return jsonb_build_object('status','owned','balance',balance);
 end if;
 offer:=public.nova_wallet_offer(p_user_id);
 price:=case when offer->>'itemId'=p_item_id then (offer->>'discountedCoinPrice')::bigint else c.coin_price end;
 if price>p_max_coins then return jsonb_build_object('status','price_changed','balance',balance); end if;
 receipt:=public.nova_wallet_record(p_user_id,'coin_shop:'||p_user_id::text||':'||p_item_id,'coin_shop',-price);
 if receipt->>'status'='insufficient' then return receipt; end if;
 if receipt->>'status'<>'applied' then raise exception 'Missing purchase inventory'; end if;
 for grant_id in select distinct unnest(c.grant_ids||array[c.item_id]) loop
  insert into public.purchases(user_id,item_id,source) values(p_user_id,grant_id,'coins') on conflict do nothing;
 end loop;
 return receipt||jsonb_build_object('item_id',p_item_id);
end; $$;
revoke all on function public.nova_wallet_buy(uuid,text,bigint) from public,anon,authenticated;
grant execute on function public.nova_wallet_buy(uuid,text,bigint) to service_role;
do $$ begin
 if to_regprocedure('public.nova_wallet_buy(uuid,text)') is not null then
  execute 'revoke execute on function public.nova_wallet_buy(uuid,text) from public,anon,authenticated,service_role';
 end if;
end $$;
commit;
