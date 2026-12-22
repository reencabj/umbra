alter table public.profiles add column alert_sound_enabled boolean not null default false;
create function private.set_alert_sound(p_enabled boolean) returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform private.require_member();
 if p_enabled is null then raise exception 'Elegí activar o desactivar el sonido.';end if;
 update public.profiles set alert_sound_enabled=p_enabled where id=auth.uid() and alert_sound_enabled is distinct from p_enabled;
 return p_enabled;
end $$;
create function public.set_alert_sound(p_enabled boolean) returns boolean language sql security invoker set search_path='' as $$select private.set_alert_sound(p_enabled)$$;
revoke all on function private.set_alert_sound(boolean),public.set_alert_sound(boolean) from public,anon;
grant execute on function private.set_alert_sound(boolean),public.set_alert_sound(boolean) to authenticated;

create table public.message_broadcasts (
 id uuid primary key default gen_random_uuid(), request_key uuid not null unique,
 sender_id uuid not null references auth.users(id), sender_name text not null,
 body text not null check(length(btrim(body)) between 1 and 4000), created_at timestamptz not null default clock_timestamp()
);
create index broadcasts_sender on public.message_broadcasts(sender_id);
create table public.broadcast_recipients (
 broadcast_id uuid not null references public.message_broadcasts(id) on delete cascade,
 organization_id uuid not null references public.organizations(id), organization_name text not null,
 message_id uuid not null unique references public.conversation_messages(id) on delete cascade,
 primary key(broadcast_id,organization_id)
);
create index broadcast_recipient_org on public.broadcast_recipients(organization_id);
alter table public.conversation_messages add column broadcast_id uuid references public.message_broadcasts(id) on delete set null,
 add constraint broadcast_is_text check(broadcast_id is null or kind='text');
create index conversation_broadcast on public.conversation_messages(broadcast_id) where broadcast_id is not null;
alter table public.message_broadcasts enable row level security;
alter table public.broadcast_recipients enable row level security;
revoke all on public.message_broadcasts,public.broadcast_recipients from public,anon,authenticated;
grant select on public.message_broadcasts,public.broadcast_recipients to authenticated;
create policy staff_broadcast_read on public.message_broadcasts for select to authenticated using((select private.is_member()));
create policy staff_recipient_read on public.broadcast_recipients for select to authenticated using((select private.is_member()));
create trigger audit_broadcast after insert or update or delete on public.message_broadcasts for each row execute function private.audit();
create trigger audit_broadcast_recipient after insert or update or delete on public.broadcast_recipients for each row execute function private.audit();

create function private.broadcast_message(p_orgs uuid[],p_body text,p_request_key uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare targets uuid[]; existing public.message_broadcasts; bid uuid; recipient record; mid uuid; person public.profiles; fresh boolean:=false; content text:=btrim(p_body);begin
 perform private.require_member();
 if p_request_key is null or content is null or length(content) not between 1 and 4000 then raise exception 'Escribí un mensaje de 1 a 4000 caracteres.';end if;
 if coalesce(cardinality(p_orgs),0)=0 or cardinality(p_orgs)>1000 or array_position(p_orgs,null) is not null then raise exception 'Seleccioná entre 1 y 1000 organizaciones.';end if;
 select array_agg(distinct x order by x) into targets from unnest(p_orgs) x;
 select * into existing from public.message_broadcasts where request_key=p_request_key;
 if not found then
  perform id from public.organizations where id=any(targets) order by id for share;
  if (select count(*) from public.organizations where id=any(targets) and active)<>cardinality(targets) then raise exception 'Una organización ya no está activa. Revisá los destinatarios.';end if;
  select * into person from public.profiles where id=auth.uid();
  insert into public.message_broadcasts(request_key,sender_id,sender_name,body) values(p_request_key,auth.uid(),coalesce(person.pseudonym,'Equipo UMBRA'),content)
  on conflict(request_key) do nothing returning id into bid;
  fresh:=found;
  if not fresh then select * into existing from public.message_broadcasts where request_key=p_request_key;end if;
 end if;
 if not fresh then
  if existing.sender_id<>auth.uid() then raise exception 'No tenés permiso para reutilizar este envío.' using errcode='42501';end if;
  if existing.body is distinct from content or (select array_agg(organization_id order by organization_id) from public.broadcast_recipients where broadcast_id=existing.id) is distinct from targets then raise exception 'Este envío ya existe con otro contenido. Volvé a revisarlo.';end if;
  return jsonb_build_object('id',existing.id,'recipient_count',cardinality(targets),'created_at',existing.created_at);
 end if;
 for recipient in select id,name from public.organizations where id=any(targets) order by id loop
  insert into public.conversation_messages(organization_id,sender_id,sender_name,sender_role,body,request_key,broadcast_id)
  values(recipient.id,auth.uid(),coalesce(person.pseudonym,'Equipo UMBRA'),person.role,content,gen_random_uuid(),bid) returning id into mid;
  insert into public.broadcast_recipients(broadcast_id,organization_id,organization_name,message_id) values(bid,recipient.id,recipient.name,mid);
 end loop;
 return (select jsonb_build_object('id',b.id,'recipient_count',cardinality(targets),'created_at',b.created_at) from public.message_broadcasts b where b.id=bid);
end $$;
create function public.broadcast_message(p_orgs uuid[],p_body text,p_request_key uuid) returns jsonb language sql security invoker set search_path='' as $$select private.broadcast_message(p_orgs,p_body,p_request_key)$$;
revoke all on function private.broadcast_message(uuid[],text,uuid),public.broadcast_message(uuid[],text,uuid) from public,anon;
grant execute on function private.broadcast_message(uuid[],text,uuid),public.broadcast_message(uuid[],text,uuid) to authenticated;
