-- A status-only operation: preserves price, washing, recipes, dates and reserved quota.
create function private.advance_order_status(p_id uuid,p_version integer,p_status text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare o public.orders; begin
 perform private.require_member();
 if p_status is null or p_status not in ('confirmed','delivered') then raise exception 'Estado de destino inválido.';end if;
 perform 1 from public.settings where id=1 for update;
 select * into o from public.orders where id=p_id for update;
 if not found then raise exception 'Pedido inexistente.';end if;
 if o.historical then perform private.require_member(true);end if;
 if p_version is null or o.version<>p_version then raise exception 'El pedido cambió. Revisá su estado actualizado antes de continuar.' using errcode='40001';end if;
 if not ((o.status='pending' and p_status='confirmed') or (o.status='confirmed' and p_status='delivered')) then
  raise exception 'Este cambio de estado ya no está disponible. Actualizá el pedido.';
 end if;
 if not o.stock_exempt then raise exception 'Abrí el pedido para actualizar su estado.';end if;
 if not exists(select 1 from public.organizations where id=o.organization_id and active) then raise exception 'La organización no está activa.';end if;
 update public.orders set status=p_status,version=version+1,updated_at=now() where id=o.id returning * into o;
 update public.organizations set contact_status=case when p_status='delivered' then 'Entregada' else 'Pedido realizado' end where id=o.organization_id;
 return jsonb_build_object('id',o.id,'number',o.number,'status',o.status,'total',o.total,'payment',o.payment,'version',o.version);
end $$;
create function public.advance_order_status(p_id uuid,p_version integer,p_status text) returns jsonb
language sql security invoker set search_path='' as $$select private.advance_order_status(p_id,p_version,p_status)$$;
revoke all on function private.advance_order_status(uuid,integer,text),public.advance_order_status(uuid,integer,text) from public,anon;
grant execute on function private.advance_order_status(uuid,integer,text),public.advance_order_status(uuid,integer,text) to authenticated;

create or replace function private.chat_order_summaries(p_org uuid,p_ids uuid[]) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or (not private.is_member() and private.client_org() is distinct from p_org) then raise exception 'No tenés acceso a esta conversación.' using errcode='42501';end if;
 if p_org is null or coalesce(cardinality(p_ids),0)>2000 then raise exception 'Consulta de pedidos inválida.';end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'number',o.number,'status',o.status,'total',o.total,'payment',o.payment,'version',o.version)),'[]'::jsonb)
 from public.orders o join public.conversation_messages m on m.order_id=o.id and m.kind='order'
 where o.organization_id=p_org and m.organization_id=p_org and o.id=any(p_ids));
end $$;
