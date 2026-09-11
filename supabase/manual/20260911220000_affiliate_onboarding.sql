-- Onboarding do afiliado (PF/PJ + PIX) e coluna de afiliado na lista de workspaces.
-- Aplicar com: npm run migrations:apply

do $$ begin
  create type public.affiliate_person_type as enum ('pf', 'pj');
exception when duplicate_object then null;
end $$;

alter table public.affiliates
  add column if not exists person_type   public.affiliate_person_type,
  add column if not exists legal_name    text,
  add column if not exists tax_id        text,
  add column if not exists phone         text,
  add column if not exists onboarded_at  timestamptz;

alter table public.affiliates
  alter column code drop not null;

comment on column public.affiliates.code is
  'Slug /r/{code}. Null até o afiliado terminar o cadastro de recebedor.';

drop function if exists public.admin_list_workspaces();

create function public.admin_list_workspaces()
returns table (
  workspace_owner_id uuid,
  owner_email text,
  owner_name text,
  created_at timestamptz,
  user_count bigint,
  contact_count bigint,
  has_whatsapp boolean,
  affiliate_name text,
  affiliate_code text,
  attribution_source text
)
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.is_super_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return query
  select
    u.id as workspace_owner_id,
    u.email::text as owner_email,
    coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', split_part(u.email, '@', 1)) as owner_name,
    u.created_at,
    (select count(*) from public.workspace_members m where m.workspace_owner_id = u.id and m.active) as user_count,
    coalesce((select count(*) from public.contacts c where c.owner_user_id = u.id), 0) as contact_count,
    exists(select 1 from public.whatsapp_instances w where w.owner_user_id = u.id) as has_whatsapp,
    aff.name as affiliate_name,
    aff.code as affiliate_code,
    coalesce(att.source::text, case when p.affiliate_id is not null then 'link' else null end) as attribution_source
  from auth.users u
  join public.user_roles r on r.user_id = u.id and r.role = 'manager'::app_role
  left join public.profiles p on p.id = u.id
  left join public.affiliate_attributions att on att.workspace_owner_id = u.id
  left join public.affiliates aff on aff.id = coalesce(p.affiliate_id, att.affiliate_id)
  order by u.created_at desc;
end $$;

grant execute on function public.admin_list_workspaces() to authenticated;

insert into public.schema_manual_migrations (filename)
values ('20260911220000_affiliate_onboarding.sql')
on conflict (filename) do nothing;

notify pgrst, 'reload schema';
