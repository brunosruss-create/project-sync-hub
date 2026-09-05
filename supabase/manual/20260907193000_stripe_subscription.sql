-- Assinatura Stripe no workspace. O browser não escreve estas colunas:
-- o trigger devolve o valor antigo se o JWT não for service_role.

alter table public.profiles
  add column if not exists stripe_customer_id text,
  add column if not exists stripe_subscription_id text,
  add column if not exists stripe_price_id text,
  add column if not exists subscription_status text,
  add column if not exists first_paid_at timestamptz;

create unique index if not exists profiles_stripe_customer_id_uidx
  on public.profiles (stripe_customer_id)
  where stripe_customer_id is not null;

create unique index if not exists profiles_stripe_subscription_id_uidx
  on public.profiles (stripe_subscription_id)
  where stripe_subscription_id is not null;

comment on column public.profiles.stripe_customer_id is
  'Customer Stripe do dono do workspace. Escrito só pelo webhook/server.';
comment on column public.profiles.subscription_status is
  'active/trialing/past_due/comped = pago. canceled/unpaid = sem entitlement. null = legado pré-Stripe.';
comment on column public.profiles.first_paid_at is
  'Primeira cobrança paga — base da garantia de 7 dias.';

create or replace function public.protect_stripe_profile_columns()
returns trigger
language plpgsql
as $$
begin
  if coalesce(auth.role(), '') = 'service_role' then
    return new;
  end if;
  new.stripe_customer_id := old.stripe_customer_id;
  new.stripe_subscription_id := old.stripe_subscription_id;
  new.stripe_price_id := old.stripe_price_id;
  new.subscription_status := old.subscription_status;
  new.first_paid_at := old.first_paid_at;
  return new;
end;
$$;

drop trigger if exists trg_protect_stripe_profile_columns on public.profiles;
create trigger trg_protect_stripe_profile_columns
  before update on public.profiles
  for each row
  execute function public.protect_stripe_profile_columns();

notify pgrst, 'reload schema';

insert into public.schema_manual_migrations (filename)
values ('20260907193000_stripe_subscription.sql')
on conflict (filename) do nothing;
