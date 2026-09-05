-- Inbox de comentários das redes (Instagram / Facebook / YouTube).
-- Uma linha por comentário remoto. Webhook comment.received e o sync da tela
-- fazem upsert. is_read é o que alimenta o badge e o filtro "Não lidos".
-- Isolado do módulo de mensageria (sem FK para contacts/messages).

create table if not exists public.social_post_comments (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  post_id uuid references public.social_posts(id) on delete set null,
  social_post_target_id uuid references public.social_post_targets(id) on delete set null,
  platform text not null check (platform in ('instagram', 'facebook', 'youtube')),
  platform_comment_id text not null,
  platform_post_id text,
  author_name text,
  author_username text,
  message text not null default '',
  remote_created_at timestamptz,
  is_hidden boolean not null default false,
  is_read boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists social_post_comments_remote_unique
  on public.social_post_comments (owner_user_id, platform, platform_comment_id);

create index if not exists social_post_comments_inbox_idx
  on public.social_post_comments (owner_user_id, platform, is_read, remote_created_at desc);

create index if not exists social_post_comments_post_idx
  on public.social_post_comments (post_id, remote_created_at desc)
  where post_id is not null;

alter table public.social_post_comments enable row level security;

drop policy if exists "owner reads social_post_comments" on public.social_post_comments;
drop policy if exists "owner inserts social_post_comments" on public.social_post_comments;
drop policy if exists "owner updates social_post_comments" on public.social_post_comments;
drop policy if exists "owner deletes social_post_comments" on public.social_post_comments;

create policy "owner reads social_post_comments"
  on public.social_post_comments for select to authenticated
  using (owner_user_id = auth.uid() or owner_user_id = public.get_my_workspace_owner());
create policy "owner inserts social_post_comments"
  on public.social_post_comments for insert to authenticated
  with check (owner_user_id = auth.uid() or owner_user_id = public.get_my_workspace_owner());
create policy "owner updates social_post_comments"
  on public.social_post_comments for update to authenticated
  using (owner_user_id = auth.uid() or owner_user_id = public.get_my_workspace_owner());
create policy "owner deletes social_post_comments"
  on public.social_post_comments for delete to authenticated
  using (owner_user_id = auth.uid() or owner_user_id = public.get_my_workspace_owner());

notify pgrst, 'reload schema';

insert into public.schema_manual_migrations (filename)
values ('20260905180000_social_post_comments.sql')
on conflict (filename) do nothing;
