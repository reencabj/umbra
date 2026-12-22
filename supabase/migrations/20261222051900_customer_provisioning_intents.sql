-- GoTrue sets app_metadata after INSERT. Provision only from a server-held, one-use intent.
-- The user_metadata field carries an opaque nonce, never a trusted role or organization claim.
create table private.client_provisioning (
 token uuid primary key default gen_random_uuid(), organization_id uuid not null unique references public.organizations(id),
 email text not null unique, username text not null unique, enabled boolean not null,
 expires_at timestamptz not null default (now()+interval '5 minutes')
);
alter table private.client_provisioning enable row level security;
revoke all on private.client_provisioning from public,anon,authenticated;

create function private.prepare_client_account(p_actor uuid,p_org uuid,p_username text,p_enabled boolean) returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid; login text:=lower(btrim(p_username)); begin
 if not exists(select 1 from public.profiles p join public.authorized_users a on a.email=p.email where p.id=p_actor and p.enabled and a.enabled and p.role='admin' and a.role='admin') then raise exception 'Se requiere un administrador habilitado.' using errcode='42501'; end if;
 if login is null or login !~ '^[a-z0-9][a-z0-9_-]{2,31}$' then raise exception 'Usuario inválido.'; end if;
 if not exists(select 1 from public.organizations where id=p_org and active) or exists(select 1 from public.client_accounts where organization_id=p_org) then raise exception 'La organización no está disponible para crear un acceso.'; end if;
 delete from private.client_provisioning where expires_at<now();
 insert into private.client_provisioning(organization_id,email,username,enabled) values(p_org,login||'@clientes.umbra.invalid',login,coalesce(p_enabled,true))
 on conflict(organization_id) do update set token=gen_random_uuid(),email=excluded.email,username=excluded.username,enabled=excluded.enabled,expires_at=now()+interval '5 minutes' returning token into result;
 return result;
end $$;
create function public.prepare_client_account(p_actor uuid,p_org uuid,p_username text,p_enabled boolean) returns uuid language sql security invoker set search_path='' as $$select private.prepare_client_account(p_actor,p_org,p_username,p_enabled)$$;
revoke all on function private.prepare_client_account(uuid,uuid,text,boolean),public.prepare_client_account(uuid,uuid,text,boolean) from public,anon,authenticated;
grant execute on function private.prepare_client_account(uuid,uuid,text,boolean),public.prepare_client_account(uuid,uuid,text,boolean) to service_role;

create or replace function private.new_user() returns trigger language plpgsql security definer set search_path='' as $$
declare a public.authorized_users; intent private.client_provisioning;
begin
 if new.raw_user_meta_data->>'umbra_client_token' is not null then
   delete from private.client_provisioning where token=(new.raw_user_meta_data->>'umbra_client_token')::uuid and email=lower(new.email) and expires_at>now() returning * into intent;
   if not found or not exists(select 1 from public.organizations where id=intent.organization_id and active) then raise exception 'Acceso de organización no autorizado.' using errcode='42501'; end if;
   insert into public.profiles(id,email,role,enabled) values(new.id,lower(new.email),'client',intent.enabled);
   insert into public.client_accounts(user_id,organization_id,username,enabled) values(new.id,intent.organization_id,intent.username,intent.enabled);
 else
   select * into a from public.authorized_users where email=lower(new.email) and enabled;
   if not found then raise exception 'Correo no autorizado. Contactá al administrador.'; end if;
   insert into public.profiles(id,email,role) values(new.id,lower(new.email),a.role);
 end if;
 return new;
end $$;

create or replace function private.sync_client_account() returns trigger language plpgsql security definer set search_path='' as $$
declare existing public.client_accounts; begin
 select * into existing from public.client_accounts where user_id=new.id;
 if found and new.raw_app_meta_data->>'umbra_client'='true' then
   if new.raw_app_meta_data->>'organization_id' is distinct from existing.organization_id::text then raise exception 'No se puede reasignar el acceso a otra organización.'; end if;
   update public.client_accounts set username=lower(btrim(new.raw_app_meta_data->>'username')),enabled=coalesce((new.raw_app_meta_data->>'enabled')::boolean,true) where user_id=new.id;
   update public.profiles set email=lower(new.email),enabled=coalesce((new.raw_app_meta_data->>'enabled')::boolean,true) where id=new.id;
 elsif found and old.raw_app_meta_data->>'umbra_client'='true' then
   raise exception 'No se puede quitar la vinculación de la organización.';
 end if;
 return new;
end $$;
