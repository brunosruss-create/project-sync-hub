-- Pedido de acesso de suporte: sessão temporária sem abrir RLS para super_admin.

create table if not exists public.support_access_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_owner_id uuid not null references auth.users(id) on delete cascade,
  requester_user_id uuid not null references auth.users(id) on delete cascade,
  requester_email text,
  reason text not null default '',
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'denied', 'revoked', 'expired')),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

create unique index if not exists support_access_requests_one_pending
  on public.support_access_requests (requester_user_id, workspace_owner_id)
  where status = 'pending';

create index if not exists support_access_requests_owner_idx
  on public.support_access_requests (workspace_owner_id, status);

create table if not exists public.support_sessions (
  supporter_user_id uuid primary key references auth.users(id) on delete cascade,
  request_id uuid not null references public.support_access_requests(id) on delete cascade,
  workspace_owner_id uuid not null references auth.users(id) on delete cascade,
  started_at timestamptz not null default now()
);

alter table public.support_access_requests enable row level security;
alter table public.support_sessions enable row level security;

drop policy if exists "support requests involved parties" on public.support_access_requests;
create policy "support requests involved parties"
  on public.support_access_requests for select to authenticated
  using (
    requester_user_id = auth.uid()
    or workspace_owner_id = auth.uid()
  );

drop policy if exists "support sessions involved parties" on public.support_sessions;
create policy "support sessions involved parties"
  on public.support_sessions for select to authenticated
  using (
    supporter_user_id = auth.uid()
    or workspace_owner_id = auth.uid()
  );

create or replace function public._support_audit(
  p_action text,
  p_resource_id uuid,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
begin
  select u.email::text into v_email from auth.users u where u.id = auth.uid();
  insert into public.audit_logs (actor_id, actor_email, action, resource_type, resource_id, metadata)
  values (auth.uid(), v_email, p_action, 'workspace', p_resource_id, coalesce(p_metadata, '{}'::jsonb));
end;
$$;

create or replace function public.active_support_workspace_owner()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select s.workspace_owner_id
  from public.support_sessions s
  join public.support_access_requests r on r.id = s.request_id
  where s.supporter_user_id = auth.uid()
    and r.status = 'approved'
    and r.expires_at is not null
    and r.expires_at > now()
  limit 1
$$;

grant execute on function public.active_support_workspace_owner() to authenticated;

create or replace function public.get_my_workspace_owner()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    public.active_support_workspace_owner(),
    (
      select workspace_owner_id from public.workspace_members
      where member_user_id = auth.uid() and active = true
      order by case when workspace_owner_id = auth.uid() then 0 else 1 end
      limit 1
    ),
    auth.uid()
  )
$$;

create or replace function public.is_workspace_manager()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
    and (
      auth.uid() = public.get_my_workspace_owner()
      or public.active_support_workspace_owner() is not null
    )
$$;

grant execute on function public.get_my_workspace_owner() to authenticated;
grant execute on function public.is_workspace_manager() to authenticated;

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

create or replace function public.decide_support_access(p_request_id uuid, p_approve boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.support_access_requests%rowtype;
begin
  select * into v_row from public.support_access_requests where id = p_request_id;
  if not found then
    raise exception 'Pedido não encontrado.';
  end if;
  if v_row.workspace_owner_id <> auth.uid() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_row.status <> 'pending' then
    raise exception 'Este pedido já foi respondido.';
  end if;

  if p_approve then
    update public.support_access_requests
    set status = 'approved',
        decided_at = now(),
        expires_at = now() + interval '8 hours'
    where id = p_request_id;
    perform public._support_audit('support.approved', v_row.workspace_owner_id, jsonb_build_object('request_id', p_request_id));
  else
    update public.support_access_requests
    set status = 'denied', decided_at = now()
    where id = p_request_id;
    perform public._support_audit('support.denied', v_row.workspace_owner_id, jsonb_build_object('request_id', p_request_id));
  end if;
end;
$$;

create or replace function public.revoke_support_access(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.support_access_requests%rowtype;
begin
  select * into v_row from public.support_access_requests where id = p_request_id;
  if not found then
    raise exception 'Pedido não encontrado.';
  end if;
  if auth.uid() <> v_row.workspace_owner_id and auth.uid() <> v_row.requester_user_id then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  update public.support_access_requests
  set status = 'revoked', decided_at = coalesce(decided_at, now())
  where id = p_request_id;

  delete from public.support_sessions where request_id = p_request_id;

  perform public._support_audit('support.revoked', v_row.workspace_owner_id, jsonb_build_object('request_id', p_request_id));
end;
$$;

create or replace function public.enter_support_session(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.support_access_requests%rowtype;
begin
  if not public.is_super_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into v_row from public.support_access_requests where id = p_request_id;
  if not found then
    raise exception 'Pedido não encontrado.';
  end if;
  if v_row.requester_user_id <> auth.uid() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_row.status <> 'approved' or v_row.expires_at is null or v_row.expires_at <= now() then
    if v_row.status = 'approved' then
      update public.support_access_requests set status = 'expired' where id = p_request_id;
    end if;
    raise exception 'Acesso não está aprovado ou já expirou.';
  end if;

  insert into public.support_sessions (supporter_user_id, request_id, workspace_owner_id, started_at)
  values (auth.uid(), p_request_id, v_row.workspace_owner_id, now())
  on conflict (supporter_user_id) do update
    set request_id = excluded.request_id,
        workspace_owner_id = excluded.workspace_owner_id,
        started_at = now();

  perform public._support_audit('support.enter', v_row.workspace_owner_id, jsonb_build_object('request_id', p_request_id));
end;
$$;

create or replace function public.leave_support_session()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
begin
  select workspace_owner_id into v_owner
  from public.support_sessions
  where supporter_user_id = auth.uid();

  delete from public.support_sessions where supporter_user_id = auth.uid();

  if v_owner is not null then
    perform public._support_audit('support.leave', v_owner, '{}'::jsonb);
  end if;
end;
$$;

grant execute on function public.request_support_access(uuid, text) to authenticated;
grant execute on function public.decide_support_access(uuid, boolean) to authenticated;
grant execute on function public.revoke_support_access(uuid) to authenticated;
grant execute on function public.enter_support_session(uuid) to authenticated;
grant execute on function public.leave_support_session() to authenticated;

revoke all on function public._support_audit(text, uuid, jsonb) from public;

notify pgrst, 'reload schema';

insert into public.schema_manual_migrations (filename)
values ('20260902140000_support_access.sql')
on conflict (filename) do nothing;
