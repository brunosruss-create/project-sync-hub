-- audit_logs.resource_id no banco é uuid, não text.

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
  values (
    auth.uid(),
    v_email,
    p_action,
    'workspace',
    p_resource_id,
    coalesce(p_metadata, '{}'::jsonb)
  );
end;
$$;

notify pgrst, 'reload schema';

insert into public.schema_manual_migrations (filename)
values ('20260902150000_support_audit_resource_uuid.sql')
on conflict (filename) do nothing;
