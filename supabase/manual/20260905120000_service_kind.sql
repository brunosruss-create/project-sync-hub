-- Tipo do item agendável: consulta (avaliação/retorno) vs serviço (procedimento).
-- Mesma tabela e mesma agenda; o tipo só muda o contexto da IA e do cadastro.
-- Idempotente.

alter table public.services
  add column if not exists kind text not null default 'service';

alter table public.services
  drop constraint if exists services_kind_check;

alter table public.services
  add constraint services_kind_check
  check (kind in ('service', 'consultation'));

comment on column public.services.kind is
  'service = procedimento/tratamento; consultation = avaliação/retorno. Agenda usa o mesmo service_id.';

-- Marca cadastros que já são consulta pelo nome (ex.: "Consulta").
update public.services
set kind = 'consultation'
where kind = 'service'
  and name ~* '(consulta|retorno|avalia)';

notify pgrst, 'reload schema';

insert into public.schema_manual_migrations (filename)
values ('20260905120000_service_kind.sql')
on conflict (filename) do nothing;
