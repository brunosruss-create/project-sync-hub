-- Pedido de suporte: dono real em auth.users (não exige linha self em workspace_members).

create or replace function public.request_support_access(p_owner_id uuid, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_email text;
  v_reason text;
begin
  if not public.is_super_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_owner_id is null or p_owner_id = auth.uid() then
    raise exception 'Não é possível pedir acesso ao próprio workspace.';
  end if;
  if not exists (select 1 from auth.users where id = p_owner_id) then
    raise exception 'Workspace não encontrado.';
  end if;

  v_reason := left(trim(coalesce(p_reason, '')), 500);
  if length(v_reason) < 3 then
    raise exception 'Descreva o motivo (mínimo 3 caracteres).';
  end if;

  select r.id into v_id
  from public.support_access_requests r
  where r.requester_user_id = auth.uid()
    and r.workspace_owner_id = p_owner_id
    and r.status = 'approved'
    and r.expires_at > now()
  order by r.created_at desc
  limit 1;
  if v_id is not null then
    return v_id;
  end if;

  select r.id into v_id
  from public.support_access_requests r
  where r.requester_user_id = auth.uid()
    and r.workspace_owner_id = p_owner_id
    and r.status = 'pending'
  limit 1;
  if v_id is not null then
    return v_id;
  end if;

  select u.email::text into v_email from auth.users u where u.id = auth.uid();

  insert into public.support_access_requests (
    workspace_owner_id, requester_user_id, requester_email, reason, status
  ) values (
    p_owner_id, auth.uid(), v_email, v_reason, 'pending'
  )
  returning id into v_id;

  perform public._support_audit('support.request', p_owner_id, jsonb_build_object('request_id', v_id, 'reason', v_reason));
  return v_id;
end;
$$;

notify pgrst, 'reload schema';

insert into public.schema_manual_migrations (filename)
values ('20260902143000_support_access_owner_check.sql')
on conflict (filename) do nothing;
