with t as (select c.oid, c.relname from pg_class c where c.relnamespace='public'::regnamespace and c.relname in ('profiles','purchases','transactions','journal_notes'))
select json_build_object(
'tables',(select json_agg(json_build_object('t',t.relname,'rls',c.relrowsecurity,'force',c.relforcerowsecurity,
   'cols',(select json_agg(json_build_object('n',a.attname,'ty',format_type(a.atttypid,a.atttypmod),'nn',a.attnotnull,'def',pg_get_expr(d.adbin,d.adrelid)) order by a.attnum) from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where a.attrelid=t.oid and a.attnum>0 and not a.attisdropped),
   'cons',(select json_agg(json_build_object('n',conname,'d',pg_get_constraintdef(oid),'ty',contype) order by contype desc) from pg_constraint where conrelid=t.oid),
   'idx',(select json_agg(pg_get_indexdef(i.indexrelid)) from pg_index i where i.indrelid=t.oid and not exists(select 1 from pg_constraint k where k.conindid=i.indexrelid)),
   'trg',(select json_agg(pg_get_triggerdef(g.oid)) from pg_trigger g where g.tgrelid=t.oid and not g.tgisinternal),
   'pol',(select json_agg(json_build_object('n',p.polname,'cmd',p.polcmd,'perm',p.polpermissive,'roles',(select json_agg(case when r=0 then 'public' else pg_get_userbyid(r) end) from unnest(p.polroles) r),'q',pg_get_expr(p.polqual,p.polrelid),'w',pg_get_expr(p.polwithcheck,p.polrelid))) from pg_policy p where p.polrelid=t.oid),
   'acl',c.relacl::text,
   'attacl',(select json_agg(json_build_object('c',a.attname,'acl',a.attacl::text)) from pg_attribute a where a.attrelid=t.oid and a.attacl is not null)
 )) from t join pg_class c on c.oid=t.oid),
'fns',(select json_agg(json_build_object('f',p.oid::regprocedure::text,'def',pg_get_functiondef(p.oid),'acl',p.proacl::text,'owner',pg_get_userbyid(p.proowner)))
  from pg_proc p where p.pronamespace='public'::regnamespace and p.prokind='f' and (p.oid in (select tgfoid from pg_trigger g join t on g.tgrelid=t.oid) or p.proname in ('profile_username_is_placeholder','profile_avatar_url_is_durable','nova_buy_companion_cosmetic','nova_complete_archive','nova_claim_quiz_reward','nova_erase_account_data','change_username','check_username','nova_record_companion_bond','nova_companion_claim_hint','nova_companion_spend_hint')) and p.proname<>'moddatetime'),
'authusers_cols',(select json_agg(json_build_object('n',column_name,'ty',data_type)) from information_schema.columns where table_schema='auth' and table_name='users')
) r;
