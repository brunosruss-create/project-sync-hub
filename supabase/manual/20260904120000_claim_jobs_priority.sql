-- Claim prioriza atendimento WhatsApp/IA sobre geração de post.
-- Assinatura da RPC inalterada (p_batch_size).

create or replace function public.claim_message_jobs(p_batch_size int default 5)
returns setof public.message_jobs
language plpgsql
security definer set search_path = public
as $$
begin
  return query
  update public.message_jobs
     set status = 'processing',
         locked_at = now(),
         attempts = attempts + 1
   where id in (
     select id from public.message_jobs
      where status = 'pending'
        and scheduled_at <= now()
      order by
        case job_type
          when 'ai_reply' then 0
          when 'booking_reminder' then 1
          when 'csat_send' then 2
          when 'scheduled_send' then 3
          when 'content_generation' then 4
          when 'render_composition' then 5
          else 6
        end,
        scheduled_at
      limit p_batch_size
      for update skip locked
   )
  returning *;
end;
$$;

insert into public.schema_manual_migrations (filename)
values ('20260904120000_claim_jobs_priority.sql')
on conflict (filename) do nothing;
