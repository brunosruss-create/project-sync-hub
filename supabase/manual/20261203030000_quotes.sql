-- ============================================================
-- 20261203030000_quotes.sql
--
-- Orçamentos (etapa 1b do módulo de vendas): proposta com itens do catálogo
-- ou avulsos, PDF, link público para o cliente e conversão em venda com os
-- mesmos dados.
--
-- Regras de desenho (iguais às de vendas, ver docs/VENDAS.md):
-- * Escrita só pelo servidor (src/lib/quotes.functions.ts). Navegador só lê.
-- * Totais calculados pelo banco.
-- * Orçamento ENVIADO não se edita: editar cria uma nova revisão (mesmo número,
--   revision + 1, link novo) e a anterior vira 'superseded'.
-- * O link público usa public_token (aleatório, 32 bytes) e é lido só pelo
--   servidor; não existe policy para anon.
-- * Não existe "aprovar pelo link": o cliente paga para agendar; quem converte
--   em venda é a equipe.
--
-- Idempotente.
-- ============================================================

alter table public.profiles
  add column if not exists sales_quote_validity_days integer not null default 7;

alter table public.profiles drop constraint if exists profiles_sales_quote_validity_check;
alter table public.profiles add constraint profiles_sales_quote_validity_check
  check (sales_quote_validity_days between 1 and 365);

create table if not exists public.quotes (
  id               uuid primary key default gen_random_uuid(),
  owner_user_id    uuid not null references auth.users(id) on delete cascade,
  number           text not null,
  revision         integer not null default 1,
  parent_quote_id  uuid references public.quotes(id) on delete set null,
  contact_id       uuid references public.contacts(id) on delete set null,
  customer_name    text not null default '',
  customer_phone   text not null default '',
  seller_user_id   uuid references auth.users(id) on delete set null,
  status           text not null default 'draft',
  currency         text not null default 'brl',
  subtotal_cents   bigint not null default 0,
  discount_cents   bigint not null default 0,
  total_cents      bigint not null default 0,
  deposit_cents    bigint not null default 0,
  valid_until      date not null default (current_date + 7),
  payment_terms    text not null default '',
  notes            text not null default '',
  public_token     text not null,
  sent_at          timestamptz,
  viewed_at        timestamptz,
  converted_sale_id uuid references public.sales(id) on delete set null,
  converted_at     timestamptz,
  cancelled_at     timestamptz,
  cancel_reason    text,
  created_by       uuid references auth.users(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint quotes_number_rev_unique unique (owner_user_id, number, revision),
  constraint quotes_token_unique unique (public_token),
  constraint quotes_status_check check (
    status in ('draft','sent','viewed','converted','cancelled','superseded')
  ),
  constraint quotes_amounts_check check (
    subtotal_cents >= 0 and discount_cents >= 0 and deposit_cents >= 0
  )
);

create index if not exists quotes_owner_created_idx on public.quotes(owner_user_id, created_at desc);
create index if not exists quotes_owner_status_idx  on public.quotes(owner_user_id, status);
create index if not exists quotes_contact_idx       on public.quotes(contact_id);

create table if not exists public.quote_items (
  id               uuid primary key default gen_random_uuid(),
  quote_id         uuid not null references public.quotes(id) on delete cascade,
  owner_user_id    uuid not null references auth.users(id) on delete cascade,
  service_id       uuid references public.services(id) on delete set null,
  name             text not null,
  description      text not null default '',
  quantity         numeric(10,2) not null default 1,
  unit_price_cents bigint not null default 0,
  total_cents      bigint not null default 0,
  sort_order       integer not null default 0,
  created_at       timestamptz not null default now(),
  constraint quote_items_qty_check check (quantity > 0),
  constraint quote_items_price_check check (unit_price_cents >= 0)
);

create index if not exists quote_items_quote_idx on public.quote_items(quote_id, sort_order);

create table if not exists public.quote_events (
  id            uuid primary key default gen_random_uuid(),
  quote_id      uuid not null references public.quotes(id) on delete cascade,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  kind          text not null,
  data          jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now()
);

create index if not exists quote_events_quote_idx on public.quote_events(quote_id, created_at);

-- Venda nascida de orçamento aponta para ele.
alter table public.sales
  add column if not exists quote_id uuid references public.quotes(id) on delete set null;

-- Totais -----------------------------------------------------------------
create or replace function public.quotes_derive_totals()
returns trigger
language plpgsql
as $$
begin
  if new.discount_cents > new.subtotal_cents then
    new.discount_cents := new.subtotal_cents;
  end if;
  new.total_cents := new.subtotal_cents - new.discount_cents;
  if new.deposit_cents > new.total_cents then
    new.deposit_cents := new.total_cents;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists quotes_derive_totals_trg on public.quotes;
create trigger quotes_derive_totals_trg
before insert or update on public.quotes
for each row execute function public.quotes_derive_totals();

create or replace function public.quote_items_before_write()
returns trigger
language plpgsql
as $$
begin
  new.total_cents := round(new.quantity * new.unit_price_cents)::bigint;
  return new;
end;
$$;

drop trigger if exists quote_items_before_write_trg on public.quote_items;
create trigger quote_items_before_write_trg
before insert or update on public.quote_items
for each row execute function public.quote_items_before_write();

create or replace function public.quote_items_after_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quote uuid := coalesce(new.quote_id, old.quote_id);
begin
  update public.quotes q set subtotal_cents = coalesce((
    select sum(i.total_cents) from public.quote_items i where i.quote_id = v_quote
  ), 0)
  where q.id = v_quote;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists quote_items_recalc_trg on public.quote_items;
create trigger quote_items_recalc_trg
after insert or update or delete on public.quote_items
for each row execute function public.quote_items_after_write();

-- Visibilidade (RLS) -----------------------------------------------------
create or replace function public.is_quote_visible(_quote_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.quotes q
     where q.id = _quote_id
       and q.owner_user_id = public.get_my_workspace_owner()
       and (
         public.is_workspace_manager()
         or q.seller_user_id = auth.uid()
         or (q.contact_id is not null and public.is_contact_visible(q.contact_id))
       )
  )
$$;

grant execute on function public.is_quote_visible(uuid) to authenticated;

alter table public.quotes       enable row level security;
alter table public.quote_items  enable row level security;
alter table public.quote_events enable row level security;

drop policy if exists "visible quotes read" on public.quotes;
create policy "visible quotes read"
  on public.quotes for select to authenticated
  using (public.is_quote_visible(id));

drop policy if exists "visible quote_items read" on public.quote_items;
create policy "visible quote_items read"
  on public.quote_items for select to authenticated
  using (public.is_quote_visible(quote_id));

drop policy if exists "visible quote_events read" on public.quote_events;
create policy "visible quote_events read"
  on public.quote_events for select to authenticated
  using (public.is_quote_visible(quote_id));

notify pgrst, 'reload schema';

insert into public.schema_manual_migrations (filename)
values ('20261203030000_quotes.sql')
on conflict (filename) do nothing;
