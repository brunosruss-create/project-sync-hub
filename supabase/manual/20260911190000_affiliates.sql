-- Afiliados: convite Super Admin, ledger por invoice, dia de repasse 1–28.
-- Escrita de dinheiro só via service role. RLS: afiliado só SELECT o próprio.
-- Aplicar com: npm run migrations:apply

do $$ begin
  create type public.affiliate_status as enum ('invited', 'active', 'blocked');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.affiliate_attribution_source as enum ('link', 'manual');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.affiliate_commission_kind as enum ('first', 'recurring', 'upgrade', 'void_adjust');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.affiliate_commission_status as enum ('hold', 'due', 'paid', 'void');
exception when duplicate_object then null;
end $$;

create table if not exists public.affiliate_payout_settings (
  id          smallint primary key default 1 check (id = 1),
  payout_day  smallint not null default 10 check (payout_day between 1 and 28),
  updated_at  timestamptz not null default now()
);

insert into public.affiliate_payout_settings (id, payout_day)
values (1, 10)
on conflict (id) do nothing;

comment on table public.affiliate_payout_settings is
  'Uma linha: dia do mês (1–28) em que o Super Admin faz o lote PIX.';

create table if not exists public.affiliates (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid unique references auth.users(id) on delete set null,
  email              text not null unique,
  name               text not null,
  code               text not null unique,
  first_month_bps    integer not null check (first_month_bps between 0 and 10000),
  recurring_bps      integer not null check (recurring_bps between 0 and 10000),
  payout_day         smallint check (payout_day is null or payout_day between 1 and 28),
  pix_key            text,
  pix_key_type       text,
  status             public.affiliate_status not null default 'invited',
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

comment on table public.affiliates is
  'Vendedor convite-only. code = /r/{code}. Taxas em bps (10000 = 100%). payout_day null herda o global.';

create index if not exists affiliates_status_idx on public.affiliates (status);

create table if not exists public.affiliate_attributions (
  workspace_owner_id uuid primary key references auth.users(id) on delete cascade,
  affiliate_id       uuid not null references public.affiliates(id) on delete restrict,
  source             public.affiliate_attribution_source not null,
  locked_at          timestamptz,
  created_at         timestamptz not null default now()
);

comment on table public.affiliate_attributions is
  'First-touch ou X1 antes do pagamento. locked_at no 1º invoice.paid; depois não troca.';

create index if not exists affiliate_attributions_affiliate_idx
  on public.affiliate_attributions (affiliate_id);

alter table public.profiles
  add column if not exists affiliate_id uuid references public.affiliates(id) on delete set null;

create index if not exists profiles_affiliate_id_idx
  on public.profiles (affiliate_id)
  where affiliate_id is not null;

create table if not exists public.affiliate_commissions (
  id                      uuid primary key default gen_random_uuid(),
  affiliate_id            uuid not null references public.affiliates(id) on delete restrict,
  workspace_owner_id      uuid not null references auth.users(id) on delete cascade,
  stripe_invoice_id       text not null,
  stripe_subscription_id  text,
  kind                    public.affiliate_commission_kind not null,
  amount_paid_cents       integer not null check (amount_paid_cents >= 0),
  bps_applied             integer not null check (bps_applied between 0 and 10000),
  commission_cents        integer not null check (commission_cents >= 0),
  status                  public.affiliate_commission_status not null,
  became_due_at           timestamptz,
  paid_at                 timestamptz,
  paid_by                 uuid references auth.users(id) on delete set null,
  paid_ref                text,
  invoice_billing_reason  text,
  created_at              timestamptz not null default now()
);

comment on table public.affiliate_commissions is
  'Ledger: uma linha por invoice. Fonte da verdade da comissão. Unique stripe_invoice_id.';

create unique index if not exists affiliate_commissions_invoice_uidx
  on public.affiliate_commissions (stripe_invoice_id);

create index if not exists affiliate_commissions_affiliate_status_idx
  on public.affiliate_commissions (affiliate_id, status);

create index if not exists affiliate_commissions_workspace_idx
  on public.affiliate_commissions (workspace_owner_id);

alter table public.affiliate_payout_settings enable row level security;
alter table public.affiliates enable row level security;
alter table public.affiliate_attributions enable row level security;
alter table public.affiliate_commissions enable row level security;

drop policy if exists "affiliate reads own row" on public.affiliates;
drop policy if exists "affiliate reads own attributions" on public.affiliate_attributions;
drop policy if exists "affiliate reads own commissions" on public.affiliate_commissions;
drop policy if exists "affiliate reads payout day" on public.affiliate_payout_settings;

create policy "affiliate reads own row"
  on public.affiliates for select to authenticated
  using (user_id = auth.uid());

create policy "affiliate reads own attributions"
  on public.affiliate_attributions for select to authenticated
  using (
    exists (
      select 1 from public.affiliates a
      where a.id = affiliate_id and a.user_id = auth.uid()
    )
  );

create policy "affiliate reads own commissions"
  on public.affiliate_commissions for select to authenticated
  using (
    exists (
      select 1 from public.affiliates a
      where a.id = affiliate_id and a.user_id = auth.uid()
    )
  );

create policy "affiliate reads payout day"
  on public.affiliate_payout_settings for select to authenticated
  using (
    exists (select 1 from public.affiliates a where a.user_id = auth.uid())
  );

insert into public.schema_manual_migrations (filename)
values ('20260911190000_affiliates.sql')
on conflict (filename) do nothing;

notify pgrst, 'reload schema';
