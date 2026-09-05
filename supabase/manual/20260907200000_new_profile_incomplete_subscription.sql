-- Cadastro novo começa sem entitlement. null nas linhas antigas continua legado.

alter table public.profiles
  alter column subscription_status set default 'incomplete';

comment on column public.profiles.subscription_status is
  'active/trialing/past_due/comped = pago. incomplete/canceled/unpaid = sem entitlement. null = legado pré-Stripe.';

create or replace function public.force_new_profile_subscription_status()
returns trigger
language plpgsql
as $$
begin
  if coalesce(auth.role(), '') = 'service_role' then
    if new.subscription_status is null then
      new.subscription_status := 'incomplete';
    end if;
    return new;
  end if;
  new.subscription_status := 'incomplete';
  return new;
end;
$$;

drop trigger if exists trg_force_new_profile_subscription_status on public.profiles;
create trigger trg_force_new_profile_subscription_status
  before insert on public.profiles
  for each row
  execute function public.force_new_profile_subscription_status();

notify pgrst, 'reload schema';

insert into public.schema_manual_migrations (filename)
values ('20260907200000_new_profile_incomplete_subscription.sql')
on conflict (filename) do nothing;
