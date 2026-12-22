begin;
create function pg_temp.portal_assert(ok boolean,message text) returns void language plpgsql as $$begin if ok is distinct from true then raise exception 'PORTAL TEST FAILED: %',message;end if;end$$;
do $$ declare blocked boolean:=false;begin
 begin insert into auth.users(id,email,raw_user_meta_data) values(gen_random_uuid(),'unauthorized-portal@example.invalid','{"umbra_client":true,"role":"admin","organization_id":"63333333-3333-4333-8333-333333333333"}');exception when others then blocked:=sqlerrm like 'Correo no autorizado%';end;
 perform pg_temp.portal_assert(blocked,'user-editable metadata cannot provision or elevate accounts');
end$$;
insert into public.authorized_users(email,role) values('portal-admin@example.invalid','admin'),('portal-operator@example.invalid','operator');
insert into auth.users(id,email) values('61111111-1111-4111-8111-111111111111','portal-admin@example.invalid'),('62222222-2222-4222-8222-222222222222','portal-operator@example.invalid');
insert into public.organizations(id,name,code,notes) values('63333333-3333-4333-8333-333333333333','PORTAL A','__PORTAL_A__','SECRET_ORG_A'),('64444444-4444-4444-8444-444444444444','PORTAL B','__PORTAL_B__','SECRET_ORG_B');
-- Match Auth Admin's real ordering: insert with one-use intent, then assign app_metadata.
set local role service_role;
select set_config('portal.token_a',public.prepare_client_account('61111111-1111-4111-8111-111111111111','63333333-3333-4333-8333-333333333333','portal-a',true)::text,true);
select set_config('portal.token_b',public.prepare_client_account('61111111-1111-4111-8111-111111111111','64444444-4444-4444-8444-444444444444','portal-b',true)::text,true);
reset role;
insert into auth.users(id,email,raw_user_meta_data) values
 ('65555555-5555-4555-8555-555555555555','portal-a@clientes.umbra.invalid',jsonb_build_object('umbra_client_token',current_setting('portal.token_a'))),
 ('66666666-6666-4666-8666-666666666666','portal-b@clientes.umbra.invalid',jsonb_build_object('umbra_client_token',current_setting('portal.token_b')));
update auth.users set raw_app_meta_data='{"umbra_client":true,"organization_id":"63333333-3333-4333-8333-333333333333","username":"portal-a"}' where id='65555555-5555-4555-8555-555555555555';
update auth.users set raw_app_meta_data='{"umbra_client":true,"organization_id":"64444444-4444-4444-8444-444444444444","username":"portal-b"}' where id='66666666-6666-4666-8666-666666666666';
select pg_temp.portal_assert((select count(*)=0 from private.client_provisioning),'one-use intent consumed by account creation');
do $$ declare blocked boolean:=false;begin
 begin insert into auth.users(id,email,raw_user_meta_data) select gen_random_uuid(),email,raw_user_meta_data from auth.users where id='65555555-5555-4555-8555-555555555555';exception when insufficient_privilege then blocked:=true;end;
 perform pg_temp.portal_assert(blocked,'provisioning nonce cannot be replayed');
end$$;
-- Existing staff sales, including internal notes, are visible only through the curated history.
select set_config('request.jwt.claim.sub','61111111-1111-4111-8111-111111111111',true);
set local role authenticated;
select public.save_order(jsonb_build_object('pricing_version',2,'crafting_version',1,'request_key',gen_random_uuid(),'organization_id','63333333-3333-4333-8333-333333333333','payment','white','status','confirmed','notes','SECRET_ORDER_A','items',jsonb_build_array(jsonb_build_object('product_id',(select id from public.products where name='Chaleco'),'quantity',1))));
select public.save_order(jsonb_build_object('pricing_version',2,'crafting_version',1,'request_key',gen_random_uuid(),'organization_id','64444444-4444-4444-8444-444444444444','payment','white','status','confirmed','notes','SECRET_ORDER_B','items',jsonb_build_array(jsonb_build_object('product_id',(select id from public.products where name='Chaleco'),'quantity',1))));
select public.send_message('64444444-4444-4444-8444-444444444444','SECRET_CHAT_B',gen_random_uuid());
select set_config('request.jwt.claim.sub','65555555-5555-4555-8555-555555555555',true);
select pg_temp.portal_assert(not private.is_member() and not private.is_admin(),'client never inherits staff membership');
select pg_temp.portal_assert((select count(*)=1 from public.profiles),'client reads only own profile');
select pg_temp.portal_assert((select count(*)=0 from public.orders) and (select count(*)=0 from public.organizations) and (select count(*)=0 from public.audit_log),'raw staff tables inaccessible');
select pg_temp.portal_assert((select count(*)=1 from public.client_accounts),'client cannot enumerate organization accounts');
do $$ declare blocked boolean:=false;begin
 begin perform public.prepare_client_account('61111111-1111-4111-8111-111111111111','63333333-3333-4333-8333-333333333333','intruder',true);exception when insufficient_privilege then blocked:=true;end;
 perform pg_temp.portal_assert(blocked,'client cannot mint a provisioning intent');
end$$;
do $$ declare blocked boolean:=false;begin
 begin update public.profiles set role='admin' where id=auth.uid();exception when insufficient_privilege then blocked:=true;end;
 perform pg_temp.portal_assert(blocked,'client cannot change own role');
 blocked:=false;begin insert into public.conversation_messages(organization_id,sender_id,sender_name,sender_role,body,request_key) values('63333333-3333-4333-8333-333333333333',auth.uid(),'ADMIN','admin','FORGED',gen_random_uuid());exception when insufficient_privilege then blocked:=true;end;
 perform pg_temp.portal_assert(blocked,'client cannot forge a staff message');
end$$;
do $$ declare d jsonb; payload jsonb; oid uuid; blocked boolean:=false; begin
 d:=public.client_portal_data();
 perform pg_temp.portal_assert(d->'organization'->>'name'='PORTAL A','own organization');
 perform pg_temp.portal_assert(jsonb_array_length(d->'orders')=1,'preexisting staff order included');
 perform pg_temp.portal_assert(d::text not like '%SECRET_%' and d::text not like '%PORTAL B%','no internal notes or foreign history');
 perform pg_temp.portal_assert(not ((d->'orders'->0) ? 'notes'),'internal notes omitted, not merely hidden');
 payload:=jsonb_build_object('request_key',gen_random_uuid(),'organization_id','64444444-4444-4444-8444-444444444444','status','delivered','total',1,'payment','black','items',jsonb_build_array(jsonb_build_object('product_id',(d->'products'->0->>'id')::uuid,'quantity',1,'unit_price',1)));
 -- Select Puissance from the allowed catalog, never from inaccessible raw tables.
 payload:=jsonb_set(payload,'{items}',jsonb_build_array(jsonb_build_object('product_id',(select value->>'id' from jsonb_array_elements(d->'products') where value->>'name'='Pistola Puissance'),'quantity',3,'material_quantity',0)));
 oid:=public.submit_client_order(payload);
 perform pg_temp.portal_assert(public.submit_client_order(payload)=oid,'client double submission idempotent');
 d:=public.client_portal_data();
 perform pg_temp.portal_assert(exists(select 1 from jsonb_array_elements(d->'orders') o where o->>'id'=oid::text and o->>'organization_id'='63333333-3333-4333-8333-333333333333' and o->>'status'='pending' and (o->>'subtotal')::int=21000 and (o->>'total')::int=31500),'organization, status, cash and washing controlled by server');
 perform pg_temp.portal_assert(exists(select 1 from jsonb_array_elements(d->'items') i where i->>'order_id'=oid::text and (i->>'material_quantity')::int=20 and (i->>'part_quantity')::int=1),'recipe controlled by server');
 begin perform public.submit_client_order(jsonb_set(payload||jsonb_build_object('request_key',gen_random_uuid()),'{items}',jsonb_build_array(jsonb_build_object('product_id',(select value->>'id' from jsonb_array_elements(d->'products') where value->>'name'='MK26'),'quantity',3))));exception when others then blocked:=sqlerrm like 'Cupo excedido%';end;
 perform pg_temp.portal_assert(blocked,'pending request reserves shared weekly quota');
 blocked:=false;begin perform public.save_order(payload);exception when insufficient_privilege then blocked:=true;end;
 perform pg_temp.portal_assert(blocked,'client cannot call staff order writer');
 blocked:=false;begin perform public.cancel_order(oid,1);exception when insufficient_privilege then blocked:=true;end;
 perform pg_temp.portal_assert(blocked,'client cannot cancel submitted order');
 blocked:=false;begin perform public.send_message('64444444-4444-4444-8444-444444444444','FORBIDDEN',gen_random_uuid());exception when insufficient_privilege then blocked:=true;end;
 perform pg_temp.portal_assert(blocked,'client cannot send to foreign chat');
 perform public.send_message('63333333-3333-4333-8333-333333333333','Hola UMBRA',gen_random_uuid());
 perform pg_temp.portal_assert(not exists(select 1 from public.conversation_messages where body='SECRET_CHAT_B'),'foreign chat rows blocked by RLS');
 perform pg_temp.portal_assert(jsonb_array_length(public.chat_inbox())=1,'client inbox contains only own conversation');
end $$;
-- Staff can read/reply and manage pending orders. Operators cannot manage accounts.
select set_config('request.jwt.claim.sub','62222222-2222-4222-8222-222222222222',true);
select pg_temp.portal_assert((select count(*)=0 from public.client_accounts),'operator cannot read account management list');
select public.send_message('63333333-3333-4333-8333-333333333333','Respuesta del equipo',gen_random_uuid());
do $$ declare o public.orders; begin select * into o from public.orders where organization_id='63333333-3333-4333-8333-333333333333' and status='pending'; perform public.cancel_order(o.id,o.version);end$$;
select set_config('request.jwt.claim.sub','65555555-5555-4555-8555-555555555555',true);
select pg_temp.portal_assert(exists(select 1 from jsonb_array_elements(public.chat_inbox()) i where (i->>'unread')::int=3),'unread staff reply and initial/updated order cards');
select public.mark_chat_read('63333333-3333-4333-8333-333333333333');
select pg_temp.portal_assert(exists(select 1 from jsonb_array_elements(public.chat_inbox()) i where (i->>'unread')::int=0),'mark chat as read');
select pg_temp.portal_assert(not exists(select 1 from jsonb_array_elements(public.client_portal_data()->'usage') i where (i->>'used')::int>1),'staff cancellation releases customer quota');
-- Disabling an account immediately blocks an existing session, without depending on token expiry.
reset role;
update auth.users set raw_app_meta_data=raw_app_meta_data||'{"enabled":false}'::jsonb where id='65555555-5555-4555-8555-555555555555';
set local role authenticated;
do $$ declare blocked boolean:=false; begin
 begin perform public.client_portal_data();exception when insufficient_privilege then blocked:=true;end;
 perform pg_temp.portal_assert(blocked,'disabled account denied immediately');
 perform pg_temp.portal_assert((select count(*)=0 from public.conversation_messages),'disabled account cannot read chat');
end$$;
reset role;
select 'ALL PORTAL ASSERTIONS PASSED' result;
rollback;
