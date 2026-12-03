-- Categorias de serviço (de volta, com outro propósito).
--
-- A versão antiga (removida em 20260724010000) era só agrupamento visual e
-- gerava fricção no cadastro. Esta é OPCIONAL e existe para a IA:
--   * com catálogo grande, a IA fala de categorias em vez de recitar 1000
--     serviços, e só recebe no prompt os serviços relevantes à conversa;
--   * `scope` diz o que entra na categoria (a IA usa para entender o pedido);
--   * `unlisted_policy` diz o que fazer quando o cliente pede algo que se
--     encaixa na categoria mas não está cadastrado:
--       'not_offered' → diz que vai verificar / não consta (padrão);
--       'quote'       → trata como trabalho sob medida: anota o pedido, diz
--                       que vai montar o orçamento e passa para a equipe.
-- Serviço sem categoria continua funcionando como sempre.
-- Idempotente.

create table if not exists public.service_categories (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  scope text not null default '',
  unlisted_policy text not null default 'not_offered',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Se sobrou a tabela antiga (banco recriado do zero roda as migrations em
-- ordem, e a de 20260724 já a remove — isto é só defesa), completa as colunas.
alter table public.service_categories add column if not exists scope text not null default '';
alter table public.service_categories add column if not exists unlisted_policy text not null default 'not_offered';
alter table public.service_categories add column if not exists sort_order integer not null default 0;
alter table public.service_categories add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'service_categories_unlisted_policy_check'
  ) then
    alter table public.service_categories
      add constraint service_categories_unlisted_policy_check
      check (unlisted_policy in ('not_offered', 'quote'));
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'service_categories_name_len_check'
  ) then
    alter table public.service_categories
      add constraint service_categories_name_len_check
      check (char_length(btrim(name)) between 1 and 80 and char_length(scope) <= 600);
  end if;
end $$;

create index if not exists service_categories_owner_idx
  on public.service_categories (owner_user_id, sort_order);
create unique index if not exists service_categories_owner_name_uidx
  on public.service_categories (owner_user_id, lower(btrim(name)));

alter table public.service_categories enable row level security;

do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'service_categories'
  loop
    execute format('drop policy if exists %I on public.service_categories', r.policyname);
  end loop;
end $$;

-- Mesmo modelo de `services`: membros do workspace leem e editam.
create policy "ws members read service_categories"
  on public.service_categories for select to authenticated
  using (owner_user_id = public.get_my_workspace_owner());

create policy "ws members insert service_categories"
  on public.service_categories for insert to authenticated
  with check (owner_user_id = public.get_my_workspace_owner());

create policy "ws members update service_categories"
  on public.service_categories for update to authenticated
  using (owner_user_id = public.get_my_workspace_owner())
  with check (owner_user_id = public.get_my_workspace_owner());

create policy "ws members delete service_categories"
  on public.service_categories for delete to authenticated
  using (owner_user_id = public.get_my_workspace_owner());

-- Serviço → categoria (opcional). Apagar a categoria só solta os serviços.
alter table public.services
  add column if not exists category_id uuid
  references public.service_categories(id) on delete set null;
create index if not exists services_category_idx on public.services (category_id);

-- Impede ligar um serviço a categoria de OUTRO workspace (a FK sozinha não
-- olha o dono, e o browser grava `services` direto com a chave anônima).
create or replace function public.services_check_category_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.category_id is not null and not exists (
    select 1 from public.service_categories c
    where c.id = new.category_id and c.owner_user_id = new.owner_user_id
  ) then
    raise exception 'Categoria inválida para este workspace' using errcode = '23503';
  end if;
  return new;
end $$;

drop trigger if exists services_check_category_owner on public.services;
create trigger services_check_category_owner
  before insert or update of category_id, owner_user_id on public.services
  for each row execute function public.services_check_category_owner();

-- Sugestões de categoria por segmento (a tela oferece "usar sugestões").
alter table public.ai_segments
  add column if not exists suggested_categories jsonb not null default '[]'::jsonb;

update public.ai_segments
set suggested_categories = '[
  {"name":"Bancos","scope":"Revestimento completo ou parcial de bancos dianteiros e/ou traseiros (couro, couro ecológico, courvin, tecido), capas sob medida, reforma de espuma e estrutura.","unlisted_policy":"quote"},
  {"name":"Consertos e reparos","scope":"Reparos pontuais: troca de faixas de banco, rasgos, costuras soltas, desgaste na lateral do assento, espuma afundada.","unlisted_policy":"quote"},
  {"name":"Laterais e portas","scope":"Forração de laterais e painéis de porta, apoios de braço, refazer ou trocar revestimento das portas.","unlisted_policy":"quote"},
  {"name":"Teto","scope":"Troca ou reparo do forro de teto (teto caído, manchado ou descolando), colunas e quebra-sol.","unlisted_policy":"quote"},
  {"name":"Carpete e porta-malas","scope":"Carpete do assoalho, tapetes sob medida, forração e acabamento do porta-malas.","unlisted_policy":"quote"},
  {"name":"Personalização","scope":"Projetos personalizados: bordados, costuras e pespontos especiais, combinações de cores e materiais, volante e manopla.","unlisted_policy":"quote"}
]'::jsonb
where slug = 'tapecaria_automotiva';

notify pgrst, 'reload schema';

insert into public.schema_manual_migrations (filename)
values ('20261203050000_service_categories.sql') on conflict (filename) do nothing;
