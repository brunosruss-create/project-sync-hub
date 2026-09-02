-- Coluna de sistema: fila depois que a IA transfere para um humano.
-- Não mistura com Aguardando (lead novo) nem com Urgente.

alter table if exists public.contacts
  drop constraint if exists contacts_kanban_column_check;

alter table if exists public.contacts
  add constraint contacts_kanban_column_check
  check (kanban_column in (
    'waiting',
    'in_progress',
    'waiting_human',
    'scheduled',
    'urgent',
    'resolved',
    'archived'
  ));

update public.kanban_columns
  set position = 3
  where slug = 'scheduled' and is_system is true and position = 2;

update public.kanban_columns
  set position = 4
  where slug = 'urgent' and is_system is true and position = 3;

update public.kanban_columns
  set position = 5
  where slug = 'resolved' and is_system is true and position = 4;

insert into public.kanban_columns (
  owner_user_id, slug, label, emoji, color, position, is_system
)
select distinct
  k.owner_user_id,
  'waiting_human',
  'Aguardando humano',
  '👤',
  '#6366F1',
  2,
  true
from public.kanban_columns k
where not exists (
  select 1
  from public.kanban_columns x
  where x.owner_user_id = k.owner_user_id
    and x.slug = 'waiting_human'
);

insert into public.schema_manual_migrations (filename)
values ('20260902180000_kanban_waiting_human.sql')
on conflict (filename) do nothing;
