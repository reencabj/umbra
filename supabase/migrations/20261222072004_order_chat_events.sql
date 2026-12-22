-- Order messages are references to current orders, not a second billing source.
-- Existing messages and orders are not backfilled into conversations.
alter table public.conversation_messages
 add column kind text not null default 'text' check(kind in ('text','order')),
 add column order_id uuid references public.orders(id) on delete cascade,
 add column activity_at timestamptz,
 add column activity_by uuid references auth.users(id),
 add constraint message_order_kind check((kind='order' and order_id is not null) or (kind='text' and order_id is null));
alter table public.conversation_messages alter column activity_at set default clock_timestamp(),alter column activity_by set default auth.uid();
create unique index conversation_order_once on public.conversation_messages(order_id) where order_id is not null;
create index conversation_org_activity on public.conversation_messages(organization_id,(coalesce(activity_at,created_at)) desc,id desc);
create index conversation_activity_by on public.conversation_messages(activity_by);

create function private.track_order_in_chat() returns trigger language plpgsql security definer set search_path='' as $$
declare person public.profiles; actor uuid:=coalesce(auth.uid(),new.created_by); label text; display text; begin
 if new.historical or actor is null then return new; end if;
 select * into person from public.profiles where id=actor;
 if not found then return new; end if;
 label:=case new.status when 'pending' then 'Pendiente' when 'confirmed' then 'Confirmado' when 'delivered' then 'Entregado' else 'Anulado' end;
 if person.role='client' then select name into display from public.organizations where id=new.organization_id;
 else display:=coalesce(person.pseudonym,'Equipo UMBRA');end if;
 if tg_op='INSERT' then
  insert into public.conversation_messages(organization_id,sender_id,sender_name,sender_role,body,request_key,kind,order_id,activity_at,activity_by)
  values(new.organization_id,actor,display,person.role,format('Pedido realizado #%s · %s',new.number,label),gen_random_uuid(),'order',new.id,clock_timestamp(),actor)
  on conflict(order_id) where order_id is not null do nothing;
 else
  update public.conversation_messages set organization_id=new.organization_id,
   body=format('Pedido realizado #%s · %s',new.number,label),activity_at=clock_timestamp(),activity_by=actor,
   sender_id=case when old.organization_id is distinct from new.organization_id then actor else sender_id end,
   sender_name=case when old.organization_id is distinct from new.organization_id then display else sender_name end,
   sender_role=case when old.organization_id is distinct from new.organization_id then person.role else sender_role end
  where order_id=new.id;
 end if;
 return new;
end $$;
revoke all on function private.track_order_in_chat() from public,anon,authenticated;
create trigger order_chat_insert after insert on public.orders for each row execute function private.track_order_in_chat();
create trigger order_chat_update after update of status,total,payment,organization_id on public.orders for each row
 when(old.status is distinct from new.status or old.total is distinct from new.total or old.payment is distinct from new.payment or old.organization_id is distinct from new.organization_id)
 execute function private.track_order_in_chat();

create function private.chat_order_summaries(p_org uuid,p_ids uuid[]) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or (not private.is_member() and private.client_org() is distinct from p_org) then raise exception 'No tenés acceso a esta conversación.' using errcode='42501';end if;
 if p_org is null or coalesce(cardinality(p_ids),0)>2000 then raise exception 'Consulta de pedidos inválida.';end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'number',o.number,'status',o.status,'total',o.total,'payment',o.payment)),'[]'::jsonb)
 from public.orders o join public.conversation_messages m on m.order_id=o.id and m.kind='order'
 where o.organization_id=p_org and m.organization_id=p_org and o.id=any(p_ids));
end $$;
create function public.chat_order_summaries(p_org uuid,p_ids uuid[]) returns jsonb language sql security invoker set search_path='' as $$select private.chat_order_summaries(p_org,p_ids)$$;
revoke all on function private.chat_order_summaries(uuid,uuid[]),public.chat_order_summaries(uuid,uuid[]) from public,anon;
grant execute on function private.chat_order_summaries(uuid,uuid[]),public.chat_order_summaries(uuid,uuid[]) to authenticated;

create or replace function private.chat_inbox() returns jsonb language plpgsql security definer set search_path='' as $$
declare own uuid:=private.client_org();begin
 if auth.uid() is null or (not private.is_member() and own is null) then raise exception 'No tenés acceso al chat.' using errcode='42501';end if;
 return (select coalesce(jsonb_agg(to_jsonb(c) order by c.last_at desc nulls last,c.organization_name),'[]'::jsonb) from (
 select o.id organization_id,o.name organization_name,m.body last_message,coalesce(m.activity_at,m.created_at) last_at,
  (select count(*)::int from public.conversation_messages u where u.organization_id=o.id and coalesce(u.activity_by,u.sender_id)<>auth.uid() and coalesce(u.activity_at,u.created_at)>coalesce(r.last_read_at,'-infinity'::timestamptz)) unread,
  (select max(coalesce(u.activity_at,u.created_at)) from public.conversation_messages u where u.organization_id=o.id and u.kind='order') order_activity_at
 from public.organizations o left join lateral (select body,created_at,activity_at from public.conversation_messages where organization_id=o.id order by coalesce(activity_at,created_at) desc,created_at desc,id desc limit 1) m on true
 left join public.conversation_reads r on r.organization_id=o.id and r.user_id=auth.uid()
 where (o.active or private.is_member()) and (private.is_member() or o.id=own)
 ) c);
end $$;
