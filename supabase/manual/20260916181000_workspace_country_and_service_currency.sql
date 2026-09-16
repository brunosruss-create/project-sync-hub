-- País do negócio e moeda em que ele cobra os clientes dele.
--
-- São duas coisas diferentes da moeda de cobrança do chatzen (essa vive no
-- Stripe): um salão mexicano assina em dólar e cobra em peso. O país é quem
-- define moeda sugerida, fuso, DDI e se CEP/CPF/UF fazem sentido na tela.
--
-- Aplicar com: npm run migrations:apply

alter table public.profiles
  add column if not exists business_country text;

alter table public.profiles
  add column if not exists service_currency text;

update public.profiles
set business_country = 'BR'
where business_country is null;

update public.profiles
set service_currency = 'brl'
where service_currency is null;

alter table public.profiles
  alter column business_country set default 'BR';

alter table public.profiles
  alter column service_currency set default 'brl';

alter table public.profiles
  alter column business_country set not null;

alter table public.profiles
  alter column service_currency set not null;

-- Lista curada (LATAM + Europa + US), espelha BUSINESS_COUNTRIES em
-- src/lib/business-country.ts. Ampliar os dois juntos.
alter table public.profiles drop constraint if exists profiles_business_country_check;
alter table public.profiles
  add constraint profiles_business_country_check check (
    business_country in (
      'BR','AR','BO','CL','CO','EC','PE','PY','UY',
      'MX','CR','DO','GT','PA','SV',
      'PT','ES','FR','DE','IT','IE','NL','BE','AT','GR','GB',
      'US'
    )
  );

-- Espelha SERVICE_CURRENCIES em src/lib/service-currency.ts.
alter table public.profiles drop constraint if exists profiles_service_currency_check;
alter table public.profiles
  add constraint profiles_service_currency_check check (
    service_currency in (
      'brl','mxn','ars','cop','clp','pen','uyu','pyg','bob',
      'crc','gtq','dop','usd','eur','gbp'
    )
  );

comment on column public.profiles.business_country is
  'País do negócio (ISO 3166-1 alpha-2). Define moeda sugerida, fuso, DDI e campos fiscais da tela.';

comment on column public.profiles.service_currency is
  'Moeda em que o lojista cobra os clientes dele (services.price_cents). Não é a moeda da assinatura do chatzen.';

insert into public.schema_manual_migrations (filename)
values ('20260916181000_workspace_country_and_service_currency.sql')
on conflict (filename) do nothing;

notify pgrst, 'reload schema';
