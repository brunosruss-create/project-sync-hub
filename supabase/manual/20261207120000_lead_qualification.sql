-- ============================================================
-- 20261207120000_lead_qualification.sql
--
-- Qualificação do lead. O VENDEDOR decide (botões); a IA só SUGERE.
-- O follow-up obedece o status:
--   new           → 1 tentativa leve (a IA pode pular caso óbvio, avisando)
--   qualified     → cadência completa
--   disqualified  → nada
--   customer      → nada (automático: agendou ou comprou — trigger abaixo)
-- E o pedido do cliente para não ser contatado fica gravado no contato.
--
-- Idempotente. Aplicada pelo GitHub Actions no push da main
-- (ou: npm run migrations:apply).
-- ============================================================

alter table public.contacts
  add column if not exists lead_status            text not null default 'new',
  add column if not exists lead_status_reason     text,
  -- 'human' = vendedor marcou (a IA não contraria); 'system' = automático (cliente).
  add column if not exists lead_status_source     text,
  add column if not exists lead_status_by         uuid,
  add column if not exists lead_status_at         timestamptz,
  -- Sugestão da IA: não muda nada até o vendedor aceitar.
  add column if not exists lead_suggestion        text,
  add column if not exists lead_suggestion_reason text,
  add column if not exists lead_suggestion_at     timestamptz,
  -- true = a IA deixou de mandar a tentativa leve por achar o caso óbvio
  -- (spam/número errado). O vendedor pode "enviar mesmo assim".
  add column if not exists lead_suggestion_skipped boolean not null default false,
  -- Cliente pediu para não receber mais mensagens (follow-up desligado).
  add column if not exists followup_opted_out_at  timestamptz,
  add column if not exists followup_optout_text   text;

alter table public.contacts drop constraint if exists contacts_lead_status_check;
alter table public.contacts add constraint contacts_lead_status_check
  check (lead_status in ('new', 'qualified', 'disqualified', 'customer'));

alter table public.contacts drop constraint if exists contacts_lead_suggestion_check;
alter table public.contacts add constraint contacts_lead_suggestion_check
  check (lead_suggestion is null or lead_suggestion in ('qualified', 'disqualified'));

create index if not exists contacts_owner_lead_status_idx
  on public.contacts (owner_user_id, lead_status);

-- Critérios da empresa (texto livre usado pela IA para sugerir).
alter table public.profiles
  add column if not exists followup_qualified_criteria    text,
  add column if not exists followup_disqualified_criteria text;

-- ── Cliente automático ───────────────────────────────────────
-- Agendou (agendamento ativo/concluído) ou tem venda → status 'customer'.
-- Não rebaixa nada: só promove. Vale inclusive para quem estava desqualificado
-- (agendou = virou cliente de fato).
create or replace function public.contacts_mark_customer(p_contact_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.contacts
     set lead_status = 'customer',
         lead_status_source = 'system',
         lead_status_reason = coalesce(lead_status_reason, 'Agendou ou comprou'),
         lead_status_at = now(),
         lead_suggestion = null,
         lead_suggestion_reason = null,
         lead_suggestion_skipped = false
   where id = p_contact_id
     and lead_status <> 'customer';
$$;

create or replace function public.trg_appointment_marks_customer()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.contact_id is not null
     and new.status in ('scheduled', 'confirmed', 'in_progress', 'completed') then
    perform public.contacts_mark_customer(new.contact_id);
  end if;
  return new;
end;
$$;

drop trigger if exists appointment_marks_customer on public.appointments;
create trigger appointment_marks_customer
  after insert or update of status, contact_id on public.appointments
  for each row execute function public.trg_appointment_marks_customer();

create or replace function public.trg_sale_marks_customer()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.contact_id is not null and coalesce(new.status, '') <> 'cancelled' then
    perform public.contacts_mark_customer(new.contact_id);
  end if;
  return new;
end;
$$;

do $$
begin
  if to_regclass('public.sales') is not null then
    execute 'drop trigger if exists sale_marks_customer on public.sales';
    execute 'create trigger sale_marks_customer after insert or update of status, contact_id on public.sales for each row execute function public.trg_sale_marks_customer()';
  end if;
end $$;

-- Backfill: quem já agendou ou comprou vira cliente.
update public.contacts c
   set lead_status = 'customer', lead_status_source = 'system',
       lead_status_reason = 'Agendou ou comprou', lead_status_at = now()
 where c.lead_status = 'new'
   and exists (
     select 1 from public.appointments a
      where a.contact_id = c.id
        and a.status in ('scheduled', 'confirmed', 'in_progress', 'completed')
   );

do $$
begin
  if to_regclass('public.sales') is not null then
    execute $q$
      update public.contacts c
         set lead_status = 'customer', lead_status_source = 'system',
             lead_status_reason = 'Agendou ou comprou', lead_status_at = now()
       where c.lead_status = 'new'
         and exists (select 1 from public.sales s
                      where s.contact_id = c.id and coalesce(s.status, '') <> 'cancelled')
    $q$;
  end if;
end $$;

insert into public.schema_manual_migrations (filename)
values ('20261207120000_lead_qualification.sql')
on conflict (filename) do nothing;

notify pgrst, 'reload schema';

select 'contacts: qualificação do lead (status, sugestão da IA, opt-out)' as status;
