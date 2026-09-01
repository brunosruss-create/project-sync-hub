-- Automações comment-to-DM (ManyChat): palavra no comentário do Instagram → Direct.
-- A Zernio executa o envio; esta tabela é o espelho local pra UI.

create table if not exists public.social_comment_automations (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  post_id uuid not null references public.social_posts(id) on delete cascade,
  target_id uuid references public.social_post_targets(id) on delete set null,
  connection_id uuid references public.social_account_connections(id) on delete set null,
  platform text not null default 'instagram' check (platform = 'instagram'),
  keyword text not null,
  dm_message text not null,
  zernio_automation_id text,
  platform_post_id text,
  status text not null default 'pending'
    check (status in ('pending', 'active', 'paused', 'failed')),
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists social_comment_automations_post_unique
  on public.social_comment_automations (post_id);

create index if not exists social_comment_automations_owner_idx
  on public.social_comment_automations (owner_user_id, created_at desc);
create index if not exists social_comment_automations_post_idx
  on public.social_comment_automations (post_id);

alter table public.social_comment_automations enable row level security;

drop policy if exists "owner reads social_comment_automations" on public.social_comment_automations;
drop policy if exists "owner inserts social_comment_automations" on public.social_comment_automations;
drop policy if exists "owner updates social_comment_automations" on public.social_comment_automations;
drop policy if exists "owner deletes social_comment_automations" on public.social_comment_automations;

create policy "owner reads social_comment_automations"
  on public.social_comment_automations for select to authenticated
  using (owner_user_id = auth.uid() or owner_user_id = public.get_my_workspace_owner());
create policy "owner inserts social_comment_automations"
  on public.social_comment_automations for insert to authenticated
  with check (owner_user_id = auth.uid() or owner_user_id = public.get_my_workspace_owner());
create policy "owner updates social_comment_automations"
  on public.social_comment_automations for update to authenticated
  using (owner_user_id = auth.uid() or owner_user_id = public.get_my_workspace_owner());
create policy "owner deletes social_comment_automations"
  on public.social_comment_automations for delete to authenticated
  using (owner_user_id = auth.uid() or owner_user_id = public.get_my_workspace_owner());

notify pgrst, 'reload schema';

insert into public.schema_manual_migrations (filename)
values ('20260901000003_social_comment_automations.sql')
on conflict (filename) do nothing;
