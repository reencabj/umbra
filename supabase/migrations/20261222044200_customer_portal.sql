-- Additive customer boundary. Existing staff, orders, prices and credentials are preserved.
alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check check(role in ('admin','operator','client'));

create table public.client_accounts (
 user_id uuid primary key references auth.users(id) on delete cascade,
 organization_id uuid not null unique references public.organizations(id),
 username text not null unique check(username=lower(btrim(username)) and username ~ '^[a-z0-9][a-z0-9_-]{2,31}$'),
 enabled boolean not null default true,
 created_at timestamptz not null default now()
);
alter table public.client_accounts enable row level security;
revoke all on public.client_accounts from anon,authenticated;
grant select on public.client_accounts to authenticated;
grant select on public.client_accounts to service_role;

create or replace function private.is_member() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles p join public.authorized_users a on a.email=lower(p.email)
 where p.id=(select auth.uid()) and p.enabled and a.enabled and p.role in ('admin','operator') and a.role in ('admin','operator'))
$$;
create or replace function private.is_admin() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles p join public.authorized_users a on a.email=lower(p.email)
 where p.id=(select auth.uid()) and p.enabled and a.enabled and p.role='admin' and a.role='admin')
$$;
create function private.client_org() returns uuid language sql stable security definer set search_path='' as $$
 select a.organization_id from public.client_accounts a join public.profiles p on p.id=a.user_id join public.organizations o on o.id=a.organization_id
 where a.user_id=(select auth.uid()) and a.enabled and p.enabled and p.role='client' and o.active
$$;
create function private.require_client() returns uuid language plpgsql security invoker set search_path='' as $$
declare org uuid:=private.client_org(); begin
 if auth.uid() is null or org is null then raise exception 'Tu organización no tiene acceso habilitado.' using errcode='42501'; end if;
 return org;
end $$;

create or replace function private.new_user() returns trigger language plpgsql security definer set search_path='' as $$
declare a public.authorized_users; meta jsonb:=coalesce(new.raw_app_meta_data,'{}'::jsonb); org uuid; login text;
begin
 if meta->>'umbra_client'='true' then
   org:=(meta->>'organization_id')::uuid; login:=lower(btrim(meta->>'username'));
   if not exists(select 1 from public.organizations where id=org and active) then raise exception 'Organización no disponible.'; end if;
   if login is null then raise exception 'Falta el usuario de la organización.'; end if;
   insert into public.profiles(id,email,role,enabled) values(new.id,lower(new.email),'client',coalesce((meta->>'enabled')::boolean,true));
   insert into public.client_accounts(user_id,organization_id,username,enabled) values(new.id,org,login,coalesce((meta->>'enabled')::boolean,true));
 else
   select * into a from public.authorized_users where email=lower(new.email) and enabled;
   if not found then raise exception 'Correo no autorizado. Contactá al administrador.'; end if;
   insert into public.profiles(id,email,role) values(new.id,lower(new.email),a.role);
 end if;
 return new;
end $$;
-- Only Auth Admin can modify app_metadata. user_metadata is never an authorization source.
create function private.sync_client_account() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.raw_app_meta_data->>'umbra_client'='true' then
   if new.raw_app_meta_data->>'umbra_client' is distinct from 'true' or new.raw_app_meta_data->>'organization_id' is distinct from old.raw_app_meta_data->>'organization_id' then
     raise exception 'No se puede reasignar el acceso a otra organización.';
   end if;
   update public.client_accounts set username=lower(btrim(new.raw_app_meta_data->>'username')),enabled=coalesce((new.raw_app_meta_data->>'enabled')::boolean,true) where user_id=new.id;
   update public.profiles set email=lower(new.email),enabled=coalesce((new.raw_app_meta_data->>'enabled')::boolean,true) where id=new.id;
 end if;
 return new;
end $$;
create trigger rp_sync_client_account after update of raw_app_meta_data on auth.users for each row execute function private.sync_client_account();
create policy client_account_read on public.client_accounts for select to authenticated using ((select private.is_admin()) or (user_id=(select auth.uid()) and (select private.client_org())=organization_id));
create policy client_profile_self on public.profiles for select to authenticated using(id=(select auth.uid()) and enabled and (select private.client_org()) is not null);
create trigger audit_client_account before insert or update or delete on public.client_accounts for each row execute function private.audit();

create function private.client_portal_data() returns jsonb language plpgsql security definer set search_path='' as $$
declare org uuid:=private.require_client(); s public.settings; result jsonb; begin
 select * into s from public.settings where id=1;
 select jsonb_build_object(
  'organization',(select jsonb_build_object('id',o.id,'name',o.name,'username',a.username) from public.organizations o join public.client_accounts a on a.organization_id=o.id where o.id=org),
  'settings',jsonb_build_object('system_name',s.system_name,'washing_bps',s.washing_bps,'reset_day',s.reset_day,'reset_minute',s.reset_minute,'timezone',s.timezone,'ticket_footer',s.ticket_footer,'ticket_compact',s.ticket_compact),
  'period_start',public.week_start(),'period_end',public.week_start()+interval '7 days',
  'products',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'description','','category_id',p.category_id,'image_path',p.image_path,'active',true,'archived',false,'material_name',p.material_name,'material_quantity',p.material_quantity,'part_name',p.part_name,'part_quantity',p.part_quantity) order by p.name),'[]'::jsonb) from public.products p join public.categories c on c.id=p.category_id where p.active and not p.archived and c.active),
  'prices',(select coalesce(jsonb_agg(jsonb_build_object('product_id',pr.product_id,'white',pr.white)),'[]'::jsonb) from public.prices pr join public.products p on p.id=pr.product_id join public.categories c on c.id=p.category_id where p.active and not p.archived and c.active),
  'categories',(select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'active',c.active,'weekly_limit',case when e.organization_id is not null then e.weekly_limit else c.weekly_limit end) order by c.name),'[]'::jsonb) from public.categories c left join public.limit_exceptions e on e.category_id=c.id and e.organization_id=org where c.active),
  'usage',(select coalesce(jsonb_agg(to_jsonb(u)),'[]'::jsonb) from (select i.category_id,sum(i.quantity)::bigint used from public.orders o join public.order_items i on i.order_id=o.id where o.organization_id=org and o.status<>'cancelled' and coalesce(o.occurred_at,o.business_date::timestamp at time zone s.timezone)>=public.week_start() and coalesce(o.occurred_at,o.business_date::timestamp at time zone s.timezone)<public.week_start()+interval '7 days' group by i.category_id) u),
  'orders',(select coalesce(jsonb_agg(to_jsonb(o)-'notes'-'created_by'-'request_key'-'import_key' order by o.number desc),'[]'::jsonb) from public.orders o where o.organization_id=org),
  'items',(select coalesce(jsonb_agg(to_jsonb(i)),'[]'::jsonb) from public.order_items i join public.orders o on o.id=i.order_id where o.organization_id=org)
 ) into result;
 return result;
end $$;
create function public.client_portal_data() returns jsonb language sql security invoker set search_path='' as $$select private.client_portal_data()$$;

create function private.submit_client_order(p jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare org uuid:=private.require_client(); s public.settings; oid uuid; line record; cat record; cap int; used_qty bigint; sub bigint:=0; wash bigint; pay text:=p->>'payment'; items jsonb:=p->'items';
begin
 select * into s from public.settings where id=1 for update;
 select id into oid from public.orders where request_key=(p->>'request_key')::uuid and organization_id=org and created_by=auth.uid();
 if found then return oid; end if;
 if p->>'request_key' is null then raise exception 'Falta la identificación del pedido.'; end if;
 if pay is null or pay not in ('white','black') then raise exception 'Seleccioná Blanco o Negro.'; end if;
 if items is null or jsonb_typeof(items)<>'array' or jsonb_array_length(items)=0 or jsonb_array_length(items)>200 then raise exception 'Agregá productos al pedido.'; end if;
 if (select count(*)<>count(distinct value->>'product_id') from jsonb_array_elements(items)) then raise exception 'Productos repetidos.'; end if;
 for line in select value from jsonb_array_elements(items) loop
   if (line.value->>'quantity') is null or (line.value->>'quantity') !~ '^[0-9]+$' or (line.value->>'quantity')::numeric not between 1 and 1000000 then raise exception 'Cantidad inválida.'; end if;
   if not exists(select 1 from public.products pr join public.categories c on c.id=pr.category_id join public.prices price on price.product_id=pr.id where pr.id=(line.value->>'product_id')::uuid and pr.active and not pr.archived and c.active) then raise exception 'Producto no disponible.'; end if;
 end loop;
 for cat in select pr.category_id,c.name,sum((j.value->>'quantity')::int) qty from jsonb_array_elements(items) j join public.products pr on pr.id=(j.value->>'product_id')::uuid join public.categories c on c.id=pr.category_id group by pr.category_id,c.name loop
   select c.weekly_limit into cap from public.categories c where c.id=cat.category_id;
   if exists(select 1 from public.limit_exceptions e where e.organization_id=org and e.category_id=cat.category_id) then select e.weekly_limit into cap from public.limit_exceptions e where e.organization_id=org and e.category_id=cat.category_id; end if;
   select coalesce(sum(i.quantity),0) into used_qty from public.orders o join public.order_items i on i.order_id=o.id where o.organization_id=org and i.category_id=cat.category_id and o.status<>'cancelled' and coalesce(o.occurred_at,o.business_date::timestamp at time zone s.timezone)>=public.week_start() and coalesce(o.occurred_at,o.business_date::timestamp at time zone s.timezone)<public.week_start()+interval '7 days';
   if cap is not null and used_qty+cat.qty>cap then raise exception 'Cupo excedido en %: utilizado %, límite %.',cat.name,used_qty,cap; end if;
 end loop;
 insert into public.orders(organization_id,organization_name,business_date,occurred_at,period_start,payment,status,washing_bps,request_key,created_by,stock_exempt)
 select o.id,o.name,(now() at time zone s.timezone)::date,now(),public.week_start(),pay,'pending',case when pay='black' then s.washing_bps else 0 end,(p->>'request_key')::uuid,auth.uid(),true from public.organizations o where o.id=org returning id into oid;
 for line in select value from jsonb_array_elements(items) loop
   insert into public.order_items(order_id,product_id,category_id,product_name,category_name,quantity,unit_price,material_name,material_quantity,part_name,part_quantity)
   select oid,pr.id,pr.category_id,pr.name,c.name,(line.value->>'quantity')::int,price.white,pr.material_name,pr.material_quantity,pr.part_name,pr.part_quantity from public.products pr join public.categories c on c.id=pr.category_id join public.prices price on price.product_id=pr.id where pr.id=(line.value->>'product_id')::uuid;
 end loop;
 select sum(quantity::bigint*unit_price) into sub from public.order_items where order_id=oid;
 wash:=case when pay='black' then floor((sub::numeric*s.washing_bps+5000)/10000)::bigint else 0 end;
 if sub+wash>9000000000000 then raise exception 'El pedido supera el importe máximo permitido.'; end if;
 update public.orders set subtotal=sub,washing=wash,total=sub+wash where id=oid;
 update public.organizations set contact_status='Pedido realizado' where id=org;
 return oid;
end $$;
create function public.submit_client_order(p jsonb) returns uuid language sql security invoker set search_path='' as $$select private.submit_client_order(p)$$;

create function private.client_photo_allowed(path text) returns boolean language sql stable security definer set search_path='' as $$
 select private.client_org() is not null and exists(select 1 from public.products p join public.categories c on c.id=p.category_id where p.image_path=path and p.active and not p.archived and c.active)
$$;
create policy client_photo_read on storage.objects for select to authenticated using(bucket_id='product-photos' and private.client_photo_allowed(name));

create table public.conversation_messages (
 id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
 sender_id uuid not null references auth.users(id), sender_name text not null, sender_role text not null check(sender_role in ('admin','operator','client')),
 body text not null check(length(btrim(body)) between 1 and 4000), request_key uuid not null unique, created_at timestamptz not null default clock_timestamp()
);
create index conversation_org_created on public.conversation_messages(organization_id,created_at,id);
create index conversation_sender on public.conversation_messages(sender_id);
create table public.conversation_reads (
 user_id uuid not null references auth.users(id) on delete cascade, organization_id uuid not null references public.organizations(id), last_read_at timestamptz not null default now(), primary key(user_id,organization_id)
);
create index conversation_reads_org on public.conversation_reads(organization_id);
alter table public.conversation_messages enable row level security;
alter table public.conversation_reads enable row level security;
revoke all on public.conversation_messages,public.conversation_reads from anon,authenticated;
grant select on public.conversation_messages,public.conversation_reads to authenticated;
create policy chat_read on public.conversation_messages for select to authenticated using((select private.is_member()) or organization_id=(select private.client_org()));
create policy receipts_self on public.conversation_reads for select to authenticated using(user_id=(select auth.uid()) and ((select private.is_member()) or organization_id=(select private.client_org())));
create trigger audit_chat before insert or update or delete on public.conversation_messages for each row execute function private.audit();

create function private.send_message(p_org uuid,p_body text,p_request_key uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare person public.profiles; oid uuid; result uuid; display text; begin
 if auth.uid() is null then raise exception 'Iniciá sesión para enviar mensajes.' using errcode='42501'; end if;
 if not private.is_member() and private.client_org() is distinct from p_org then raise exception 'No tenés acceso a esta conversación.' using errcode='42501'; end if;
 if p_org is null or not exists(select 1 from public.organizations where id=p_org and active) then raise exception 'Organización no disponible.'; end if;
 if p_body is null or length(btrim(p_body)) not between 1 and 4000 or p_request_key is null then raise exception 'El mensaje debe tener entre 1 y 4000 caracteres.'; end if;
 select id into result from public.conversation_messages where request_key=p_request_key and sender_id=auth.uid() and organization_id=p_org;
 if found then return result; end if;
 select * into person from public.profiles where id=auth.uid();
 if person.role='client' then select name into display from public.organizations where id=p_org; else display:=coalesce(person.pseudonym,'Equipo UMBRA'); end if;
 insert into public.conversation_messages(organization_id,sender_id,sender_name,sender_role,body,request_key) values(p_org,auth.uid(),display,person.role,btrim(p_body),p_request_key) on conflict(request_key) do nothing returning id into result;
 if result is null then select id into result from public.conversation_messages where request_key=p_request_key and sender_id=auth.uid() and organization_id=p_org; end if;
 if result is null then raise exception 'No se pudo identificar el mensaje. Volvé a intentarlo.'; end if;
 return result;
end $$;
create function public.send_message(p_org uuid,p_body text,p_request_key uuid) returns uuid language sql security invoker set search_path='' as $$select private.send_message(p_org,p_body,p_request_key)$$;
create function private.mark_chat_read(p_org uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or (not private.is_member() and private.client_org() is distinct from p_org) then raise exception 'No tenés acceso a esta conversación.' using errcode='42501'; end if;
 if p_org is null then raise exception 'Seleccioná una conversación.'; end if;
 insert into public.conversation_reads(user_id,organization_id,last_read_at) values(auth.uid(),p_org,clock_timestamp()) on conflict(user_id,organization_id) do update set last_read_at=excluded.last_read_at;
end $$;
create function public.mark_chat_read(p_org uuid) returns void language sql security invoker set search_path='' as $$select private.mark_chat_read(p_org)$$;

create function private.chat_inbox() returns jsonb language plpgsql security definer set search_path='' as $$
declare own uuid:=private.client_org(); begin
 if auth.uid() is null or (not private.is_member() and own is null) then raise exception 'No tenés acceso al chat.' using errcode='42501'; end if;
 return (select coalesce(jsonb_agg(to_jsonb(c) order by c.last_at desc nulls last,c.organization_name),'[]'::jsonb) from (
 select o.id organization_id,o.name organization_name,m.body last_message,m.created_at last_at,
 (select count(*)::int from public.conversation_messages u where u.organization_id=o.id and u.sender_id<>auth.uid() and u.created_at>coalesce(r.last_read_at,'-infinity'::timestamptz)) unread
 from public.organizations o left join lateral (select body,created_at from public.conversation_messages where organization_id=o.id order by created_at desc,id desc limit 1) m on true left join public.conversation_reads r on r.organization_id=o.id and r.user_id=auth.uid()
 where (o.active or private.is_member()) and (private.is_member() or o.id=own)
 ) c);
end $$;
create function public.chat_inbox() returns jsonb language sql security invoker set search_path='' as $$select private.chat_inbox()$$;

revoke all on function private.client_org(),private.require_client(),private.client_portal_data(),private.submit_client_order(jsonb),private.client_photo_allowed(text),private.send_message(uuid,text,uuid),private.mark_chat_read(uuid),private.chat_inbox(),private.sync_client_account(),public.client_portal_data(),public.submit_client_order(jsonb),public.send_message(uuid,text,uuid),public.mark_chat_read(uuid),public.chat_inbox() from public,anon;
grant execute on function private.client_org(),private.require_client(),private.client_portal_data(),private.submit_client_order(jsonb),private.client_photo_allowed(text),private.send_message(uuid,text,uuid),private.mark_chat_read(uuid),private.chat_inbox(),public.client_portal_data(),public.submit_client_order(jsonb),public.send_message(uuid,text,uuid),public.mark_chat_read(uuid),public.chat_inbox() to authenticated;
-- Realtime delivers only rows readable through the chat RLS policy.
do $$ begin if exists(select 1 from pg_publication where pubname='supabase_realtime') and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='conversation_messages') then alter publication supabase_realtime add table public.conversation_messages; end if; end $$;
