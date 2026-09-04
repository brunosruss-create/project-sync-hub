-- Limite de chamadas de IA por workspace (janela 60s), atômico entre workers.

create table if not exists public.workspace_ai_rate (
  workspace_owner_id uuid primary key,
  window_started_at timestamptz not null,
  call_count integer not null default 0
);

comment on table public.workspace_ai_rate is
  'Janela deslizante de 60s para try_consume_ai_rate. Service role only.';

alter table public.workspace_ai_rate enable row level security;

create or replace function public.try_consume_ai_rate(p_owner uuid, p_limit int)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  rec public.workspace_ai_rate%rowtype;
begin
  if p_owner is null then
    return true;
  end if;
  if p_limit is null or p_limit < 1 then
    return true;
  end if;

  insert into public.workspace_ai_rate (workspace_owner_id, window_started_at, call_count)
  values (p_owner, now(), 0)
  on conflict (workspace_owner_id) do nothing;

  select * into rec
    from public.workspace_ai_rate
   where workspace_owner_id = p_owner
   for update;

  if rec.window_started_at <= now() - interval '60 seconds' then
    update public.workspace_ai_rate
       set window_started_at = now(),
           call_count = 1
     where workspace_owner_id = p_owner;
    return true;
  end if;

  if rec.call_count >= p_limit then
    return false;
  end if;

  update public.workspace_ai_rate
     set call_count = call_count + 1
   where workspace_owner_id = p_owner;
  return true;
end;
$$;

revoke all on function public.try_consume_ai_rate(uuid, int) from public;
grant execute on function public.try_consume_ai_rate(uuid, int) to service_role;

insert into public.schema_manual_migrations (filename)
values ('20260904120100_workspace_ai_rate.sql')
on conflict (filename) do nothing;
