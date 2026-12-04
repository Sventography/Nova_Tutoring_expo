-- Generated from the shipped virtual Shop catalog.
begin;
insert into public.nova_wallet_catalog(item_id,coin_price,enabled,aliases,grant_ids,deal) values
('cursor:glow',3000,true,array['cursor_glow','cursor:glow']::text[],array['cursor:glow']::text[],true),
('cursor:orb',3000,true,array['cursor_orb','cursor:orb']::text[],array['cursor:orb']::text[],true),
('cursor:star-trail',3000,true,array['cursor_star_trail','cursor:star-trail','cursor:star_trail']::text[],array['cursor:star-trail']::text[],true),
('theme:neon',6000,true,array['theme_neon','theme:neon']::text[],array['theme:neon']::text[],true),
('theme:starry',6000,true,array['theme_starry','theme:starry']::text[],array['theme:starry']::text[],true),
('theme:pink',6000,true,array['theme_pink','theme:pink']::text[],array['theme:pink']::text[],true),
('theme:dark',6000,true,array['theme_dark','theme:dark']::text[],array['theme:dark']::text[],true),
('theme:mint',6000,true,array['theme_mint','theme:mint']::text[],array['theme:mint']::text[],true),
('theme:glitter',6000,true,array['theme_glitter','theme:glitter']::text[],array['theme:glitter']::text[],true),
('theme:blackgold',6000,true,array['theme_black_gold','theme:blackgold','theme_blackgold']::text[],array['theme:blackgold']::text[],true),
('theme:crimson',6000,true,array['theme_crimson','theme:crimson','theme_crimson_dream']::text[],array['theme:crimson']::text[],true),
('theme:emerald',6000,true,array['theme_emerald','theme:emerald','theme_emerald_wave']::text[],array['theme:emerald']::text[],true),
('theme:neonpurple',6000,true,array['theme_neon_purple','theme:neonpurple','theme_neonpurple']::text[],array['theme:neonpurple']::text[],true),
('theme:silver',6000,true,array['theme_silver','theme:silver','theme_silver_frost']::text[],array['theme:silver']::text[],true),
('companion:nova-bunny',1000,true,array['companion:nova_bunny','companion_nova_bunny_1','companion_nova_bunny']::text[],array[]::text[],false),
('companion:balloons',1000,true,array['companion:balloons','companion_balloons']::text[],array[]::text[],false),
('companion:hearts',1000,true,array['companion:hearts','companion_hearts']::text[],array[]::text[],false),
('companion:sleepy-moon',1000,true,array['companion:sleepy_moon','companion_sleepy_moon']::text[],array[]::text[],false),
('companion:star-blow',1000,true,array['companion:star_blow','companion_star_blow']::text[],array[]::text[],false),
('companion:star-explode',1000,true,array['companion:star_explode','companion_star_explode']::text[],array[]::text[],false),
('companion:star-throw',1000,true,array['companion:star_throw','companion_star_throw']::text[],array[]::text[],false),
('companion:party-3d',1000,true,array['companion:party_3d','companion_party_3d']::text[],array[]::text[],false),
('companion:party-3d-2',1000,true,array['companion:party_3d_2','companion_party_3d_2']::text[],array[]::text[],false),
('companion:coins-rain',1000,true,array['companion:coins_rain','companion_coins_rain']::text[],array[]::text[],false),
('companion:reading-buddy',1000,true,array['companion:reading_buddy','companion_reading_buddy']::text[],array[]::text[],false)
on conflict(item_id) do update set coin_price=excluded.coin_price,enabled=excluded.enabled,aliases=excluded.aliases,grant_ids=excluded.grant_ids,deal=excluded.deal;
commit;
