-- Desfecho Compareceu / Faltou no atendimento.
-- `no_show` no check de status: ver 20260904191000_appointments_status_no_show.sql.
-- Histórico do lead (`appointment_events.kind`) e o gatilho de CSAT é que
-- precisam saber dos novos valores: falta ≠ cancelamento, e não dispara pesquisa.

alter table public.appointment_events
  drop constraint if exists appointment_events_kind_check;

alter table public.appointment_events
  add constraint appointment_events_kind_check
  check (kind in ('created', 'rescheduled', 'cancelled', 'completed', 'no_show'));

create or replace function public.enqueue_csat_on_resolve()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_enabled boolean;
  v_survey  uuid;
  v_delay   interval;
begin
  begin
    select msg_csat_enabled into v_enabled
      from public.profiles where id = new.owner_user_id;
    if not coalesce(v_enabled, false) then
      return null;
    end if;

    -- Faltou agora: não pergunta "como foi o atendimento?".
    if exists (
      select 1
        from public.appointments a
       where a.contact_id = new.id
         and a.owner_user_id = new.owner_user_id
         and a.status = 'no_show'
         and a.starts_at > now() - interval '36 hours'
         and not exists (
           select 1 from public.appointments b
            where b.contact_id = new.id
              and b.owner_user_id = new.owner_user_id
              and b.status = 'completed'
              and b.starts_at >= a.starts_at
         )
    ) then
      return null;
    end if;

    v_delay := interval '5 minutes' + (random() * interval '5 minutes');

    insert into public.csat_surveys (owner_user_id, contact_id, assigned_agent_id)
    select new.owner_user_id, new.id, new.assigned_agent_id
     where not exists (
       select 1 from public.csat_surveys s
        where s.contact_id = new.id
          and (
            s.status in ('pending','sent')
            or s.created_at > now() - interval '7 days'
          )
     )
    returning id into v_survey;

    if v_survey is null then
      return null;
    end if;

    insert into public.message_jobs
      (workspace_owner_id, contact_id, instance_name, payload, job_type, scheduled_at)
    values (
      new.owner_user_id,
      new.id,
      'zf_' || substr(replace(new.owner_user_id::text, '-', ''), 1, 24),
      jsonb_build_object('survey_id', v_survey),
      'csat_send',
      now() + v_delay
    );
  exception when others then
    raise warning '[enqueue_csat_on_resolve] contato=% erro=%', new.id, sqlerrm;
  end;
  return null;
end;
$$;

notify pgrst, 'reload schema';

insert into public.schema_manual_migrations (filename)
values ('20260904190000_appointment_attendance.sql')
on conflict (filename) do nothing;
