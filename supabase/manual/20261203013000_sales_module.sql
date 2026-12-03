-- ============================================================
-- 20261203013000_sales_module.sql
--
-- Módulo de vendas (etapa 1a): formas de pagamento configuráveis, vendas
-- (balcão / WhatsApp / orçamento), itens, pagamentos (sinal, parcial,
-- quitação, estorno) e histórico.
--
-- Regras de desenho:
-- * Escrita SÓ pelo servidor (service role, src/lib/sales.functions.ts), que
--   aplica papel, limite de desconto e filtro por owner_user_id. O navegador
--   só lê, e a RLS abaixo limita a leitura: gestor vê tudo do workspace;
--   atendente vê as vendas em que é vendedor, de contato visível a ele, ou
--   em que é o profissional (login vinculado).
-- * Totais, valor pago, pendente, saldo e situação de pagamento são
--   calculados pelo BANCO (triggers). Ninguém digita saldo.
-- * Itens guardam cópia de nome e preço: mudar o catálogo não altera venda.
-- * Comissão (etapa 2) depende de seller_user_id, ready_* e delivered_*,
--   que já ficam gravados desde já.
--
-- Idempotente.
-- ============================================================

-- 1) Configuração do módulo no workspace (linha do dono em profiles) --------
alter table public.profiles
  add column if not exists sales_enabled boolean not null default false,
  add column if not exists sales_default_deposit_percent numeric(5,2) not null default 0,
  add column if not exists sales_agent_max_discount_percent numeric(5,2) not null default 0,
  add column if not exists sales_pix_requires_manager boolean not null default false,
  add column if not exists sales_schedule_mode text not null default 'normal',
  add column if not exists sales_receipt_footer text not null default '';

alter table public.profiles drop constraint if exists profiles_sales_schedule_mode_check;
alter table public.profiles add constraint profiles_sales_schedule_mode_check
  check (sales_schedule_mode in ('normal', 'after_payment'));

alter table public.profiles drop constraint if exists profiles_sales_percent_check;
alter table public.profiles add constraint profiles_sales_percent_check
  check (
    sales_default_deposit_percent between 0 and 100
    and sales_agent_max_discount_percent between 0 and 100
  );

-- 2) Formas de pagamento ------------------------------------------------------
create table if not exists public.payment_methods (
  id                uuid primary key default gen_random_uuid(),
  owner_user_id     uuid not null references auth.users(id) on delete cascade,
  kind              text not null,
  name              text not null,
  is_active         boolean not null default true,
  show_to_customer  boolean not null default false,
  requires_proof    boolean not null default false,
  max_installments  integer not null default 1,
  fee_percent       numeric(5,2) not null default 0,
  pix_key           text not null default '',
  pix_key_type      text not null default '',
  pix_receiver_name text not null default '',
  sort_order        integer not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint payment_methods_kind_check check (
    kind in ('pix','cash','debit_card','credit_card','bank_transfer','boleto','other')
  ),
  constraint payment_methods_installments_check check (max_installments between 1 and 36),
  constraint payment_methods_fee_check check (fee_percent between 0 and 100)
);

create index if not exists payment_methods_owner_idx
  on public.payment_methods(owner_user_id, is_active, sort_order);

-- 3) Vendas ------------------------------------------------------------------
create table if not exists public.sales (
  id               uuid primary key default gen_random_uuid(),
  owner_user_id    uuid not null references auth.users(id) on delete cascade,
  number           text not null,
  contact_id       uuid references public.contacts(id) on delete set null,
  customer_name    text not null default '',
  customer_phone   text not null default '',
  seller_user_id   uuid references auth.users(id) on delete set null,
  professional_id  uuid references public.professionals(id) on delete set null,
  origin           text not null default 'counter',
  status           text not null default 'open',
  currency         text not null default 'brl',
  subtotal_cents   bigint not null default 0,
  discount_cents   bigint not null default 0,
  total_cents      bigint not null default 0,
  deposit_cents    bigint not null default 0,
  paid_cents       bigint not null default 0,
  pending_cents    bigint not null default 0,
  balance_cents    bigint not null default 0,
  payment_status   text not null default 'unpaid',
  notes            text not null default '',
  payment_terms    text not null default '',
  scheduled_without_payment_reason text,
  ready_at         timestamptz,
  ready_by         uuid references auth.users(id) on delete set null,
  delivered_at     timestamptz,
  delivered_by     uuid references auth.users(id) on delete set null,
  cancelled_at     timestamptz,
  cancelled_by     uuid references auth.users(id) on delete set null,
  cancel_reason    text,
  created_by       uuid references auth.users(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint sales_number_unique unique (owner_user_id, number),
  constraint sales_origin_check check (origin in ('counter','whatsapp','quote')),
  constraint sales_status_check check (
    status in ('open','in_progress','ready','delivered','cancelled')
  ),
  constraint sales_payment_status_check check (
    payment_status in ('unpaid','deposit_paid','partial','paid')
  ),
  constraint sales_amounts_check check (
    subtotal_cents >= 0 and discount_cents >= 0 and deposit_cents >= 0
  )
);

create index if not exists sales_owner_created_idx on public.sales(owner_user_id, created_at desc);
create index if not exists sales_owner_status_idx  on public.sales(owner_user_id, status);
create index if not exists sales_contact_idx       on public.sales(contact_id);
create index if not exists sales_seller_idx        on public.sales(seller_user_id);

create table if not exists public.sale_items (
  id               uuid primary key default gen_random_uuid(),
  sale_id          uuid not null references public.sales(id) on delete cascade,
  owner_user_id    uuid not null references auth.users(id) on delete cascade,
  service_id       uuid references public.services(id) on delete set null,
  name             text not null,
  description      text not null default '',
  quantity         numeric(10,2) not null default 1,
  unit_price_cents bigint not null default 0,
  total_cents      bigint not null default 0,
  sort_order       integer not null default 0,
  created_at       timestamptz not null default now(),
  constraint sale_items_qty_check check (quantity > 0),
  constraint sale_items_price_check check (unit_price_cents >= 0)
);

create index if not exists sale_items_sale_idx on public.sale_items(sale_id, sort_order);

create table if not exists public.sale_payments (
  id                uuid primary key default gen_random_uuid(),
  sale_id           uuid not null references public.sales(id) on delete cascade,
  owner_user_id     uuid not null references auth.users(id) on delete cascade,
  payment_method_id uuid references public.payment_methods(id) on delete set null,
  method_kind       text not null,
  method_name       text not null,
  type              text not null default 'payment',
  amount_cents      bigint not null,
  installments      integer not null default 1,
  status            text not null default 'confirmed',
  paid_at           timestamptz not null default now(),
  notes             text not null default '',
  proof_path        text,
  recorded_by       uuid references auth.users(id) on delete set null,
  recorded_at       timestamptz not null default now(),
  confirmed_by      uuid references auth.users(id) on delete set null,
  confirmed_at      timestamptz,
  rejected_by       uuid references auth.users(id) on delete set null,
  rejected_at       timestamptz,
  reject_reason     text,
  constraint sale_payments_type_check check (type in ('payment','refund')),
  constraint sale_payments_status_check check (status in ('pending','confirmed','rejected')),
  constraint sale_payments_amount_check check (amount_cents > 0),
  constraint sale_payments_installments_check check (installments between 1 and 36)
);

create index if not exists sale_payments_sale_idx  on public.sale_payments(sale_id, recorded_at);
create index if not exists sale_payments_owner_idx on public.sale_payments(owner_user_id, status, recorded_at desc);

create table if not exists public.sale_events (
  id            uuid primary key default gen_random_uuid(),
  sale_id       uuid not null references public.sales(id) on delete cascade,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  kind          text not null,
  data          jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now()
);

create index if not exists sale_events_sale_idx on public.sale_events(sale_id, created_at);

-- 4) Cálculo de totais (fonte única de verdade) -------------------------------
-- Itens e pagamentos atualizam subtotal/pago/pendente; o BEFORE UPDATE em
-- sales deriva total, saldo e situação de pagamento a partir deles.
create or replace function public.sales_derive_totals()
returns trigger
language plpgsql
as $$
begin
  if new.discount_cents > new.subtotal_cents then
    new.discount_cents := new.subtotal_cents;
  end if;
  new.total_cents   := new.subtotal_cents - new.discount_cents;
  new.balance_cents := new.total_cents - new.paid_cents;
  new.payment_status := case
    when new.total_cents > 0 and new.paid_cents >= new.total_cents then 'paid'
    when new.total_cents = 0 and new.subtotal_cents > 0 then 'paid'
    when new.paid_cents <= 0 then 'unpaid'
    when new.deposit_cents > 0 and new.paid_cents >= new.deposit_cents then 'deposit_paid'
    else 'partial'
  end;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists sales_derive_totals_trg on public.sales;
create trigger sales_derive_totals_trg
before insert or update on public.sales
for each row execute function public.sales_derive_totals();

create or replace function public.sales_recalc(p_sale_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.sales s set
    subtotal_cents = coalesce((
      select sum(i.total_cents) from public.sale_items i where i.sale_id = p_sale_id
    ), 0),
    paid_cents = coalesce((
      select sum(case when p.type = 'refund' then -p.amount_cents else p.amount_cents end)
        from public.sale_payments p
       where p.sale_id = p_sale_id and p.status = 'confirmed'
    ), 0),
    pending_cents = coalesce((
      select sum(p.amount_cents) from public.sale_payments p
       where p.sale_id = p_sale_id and p.status = 'pending' and p.type = 'payment'
    ), 0)
  where s.id = p_sale_id;
end;
$$;

revoke all on function public.sales_recalc(uuid) from public, anon, authenticated;

create or replace function public.sale_items_before_write()
returns trigger
language plpgsql
as $$
begin
  new.total_cents := round(new.quantity * new.unit_price_cents)::bigint;
  return new;
end;
$$;

drop trigger if exists sale_items_before_write_trg on public.sale_items;
create trigger sale_items_before_write_trg
before insert or update on public.sale_items
for each row execute function public.sale_items_before_write();

create or replace function public.sales_children_after_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    perform public.sales_recalc(old.sale_id);
    return old;
  end if;
  perform public.sales_recalc(new.sale_id);
  if tg_op = 'UPDATE' and old.sale_id is distinct from new.sale_id then
    perform public.sales_recalc(old.sale_id);
  end if;
  return new;
end;
$$;

drop trigger if exists sale_items_recalc_trg on public.sale_items;
create trigger sale_items_recalc_trg
after insert or update or delete on public.sale_items
for each row execute function public.sales_children_after_write();

drop trigger if exists sale_payments_recalc_trg on public.sale_payments;
create trigger sale_payments_recalc_trg
after insert or update or delete on public.sale_payments
for each row execute function public.sales_children_after_write();

-- 5) Visibilidade (RLS) ------------------------------------------------------
create or replace function public.is_sale_visible(_sale_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.sales s
     where s.id = _sale_id
       and s.owner_user_id = public.get_my_workspace_owner()
       and (
         public.is_workspace_manager()
         or s.seller_user_id = auth.uid()
         or (s.contact_id is not null and public.is_contact_visible(s.contact_id))
         or exists (
           select 1 from public.professionals p
            where p.id = s.professional_id and p.linked_user_id = auth.uid()
         )
       )
  )
$$;

grant execute on function public.is_sale_visible(uuid) to authenticated;

alter table public.payment_methods enable row level security;
alter table public.sales           enable row level security;
alter table public.sale_items      enable row level security;
alter table public.sale_payments   enable row level security;
alter table public.sale_events     enable row level security;

drop policy if exists "ws members read payment_methods" on public.payment_methods;
create policy "ws members read payment_methods"
  on public.payment_methods for select to authenticated
  using (owner_user_id = public.get_my_workspace_owner());

drop policy if exists "visible sales read" on public.sales;
create policy "visible sales read"
  on public.sales for select to authenticated
  using (public.is_sale_visible(id));

drop policy if exists "visible sale_items read" on public.sale_items;
create policy "visible sale_items read"
  on public.sale_items for select to authenticated
  using (public.is_sale_visible(sale_id));

drop policy if exists "visible sale_payments read" on public.sale_payments;
create policy "visible sale_payments read"
  on public.sale_payments for select to authenticated
  using (public.is_sale_visible(sale_id));

drop policy if exists "visible sale_events read" on public.sale_events;
create policy "visible sale_events read"
  on public.sale_events for select to authenticated
  using (public.is_sale_visible(sale_id));

-- Sem policy de insert/update/delete: o navegador não escreve nessas tabelas.

-- 6) Comprovantes: bucket PRIVADO (o chat-media é público por URL) -----------
insert into storage.buckets (id, name, public)
values ('payment-proofs', 'payment-proofs', false)
on conflict (id) do update set public = false;

notify pgrst, 'reload schema';

insert into public.schema_manual_migrations (filename)
values ('20261203013000_sales_module.sql')
on conflict (filename) do nothing;
