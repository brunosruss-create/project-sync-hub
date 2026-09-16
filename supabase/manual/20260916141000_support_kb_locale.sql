-- Locale dos artigos da KB (pt/en/es). Assistente do ticket filtra pelo idioma do workspace.
-- Aplicar com: npm run migrations:apply

alter table public.support_kb
  add column if not exists locale text not null default 'pt';

alter table public.support_kb drop constraint if exists support_kb_locale_check;
alter table public.support_kb
  add constraint support_kb_locale_check check (locale in ('pt', 'en', 'es'));

create index if not exists support_kb_locale_active_idx
  on public.support_kb (locale, is_active);

comment on column public.support_kb.locale is
  'Idioma do artigo (pt|en|es). A assistente do ticket busca só o locale do workspace.';

-- EN
insert into public.support_kb (title, content, category, source, is_active, locale)
select v.title, v.content, v.category::public.support_ticket_categoria, v.source, true, 'en'
from (
  values
    (
      'Shop hours versus AI hours',
      'These are two settings. Opening hours live in Settings › Business (when the shop is open and the calendar offers slots). The assistant''s hours live in AI agent: that is when she replies on her own on WhatsApp, Instagram or Messenger. Outside her hours she does not chat, even if the shop is open — unless you turned on the out-of-hours notice. Follow-up can also respect AI hours. This ticket is ChatZen product support, not the inbox assistant.',
      'duvida_uso',
      'faq'
    ),
    (
      'How to cancel and use the 7-day guarantee',
      'Cancel only in the panel: Settings › Plans. The first month has a 7-day guarantee: cancelling in that window refunds on Stripe and Official WhatsApp, Instagram and Facebook disconnect immediately. After the guarantee, cancel takes effect at the end of the paid cycle. Late payment has 7 days of grace before Official channels disconnect. WhatsApp via QR is not part of that disconnect. After cancelling, Official channels need to be authorized again in Channels.',
      'cobranca',
      'faq'
    ),
    (
      'Meta templates and the 24-hour window on Official WhatsApp',
      'On Official WhatsApp the business can only start a chat outside the 24-hour window with a Meta-approved template. Templates exist from the Front desk plan (not Start). The window opens when the contact writes; inside it the inbox sends free-form text. Outside it, use an approved template. Meta bills that window on the number — it is not the ChatZen conversation quota. WhatsApp via QR does not use Meta templates.',
      'integracao',
      'faq'
    ),
    (
      'Start, Front desk and Operations plans',
      'ChatZen has three monthly plans. Start: WhatsApp (QR or Official), inbox and AI assistant. Front desk: that plus Instagram and Facebook in the inbox, departments, rotation and Meta templates. Operations: Front desk plus publishing and comment-to-DM. A conversation is one person on one channel in the month, not each message. Official WhatsApp fees are billed by Meta separately.',
      'cobranca',
      'documentacao'
    ),
    (
      '7-day guarantee',
      'The first month has a 7-day guarantee. Cancel in Settings › Plans. Inside the window, Stripe refunds. After that, cancel ends at the close of the paid cycle. Late payment has 7 days of grace before Official WhatsApp, Instagram and Facebook disconnect.',
      'cobranca',
      'documentacao'
    ),
    (
      'WhatsApp via QR versus Official WhatsApp',
      'Two ways to connect WhatsApp. Via QR: point the phone camera at the QR in Channels; fastest path. Official: needs a number and Meta-approved templates; proactive messages outside the 24-hour window need a template. Each workspace uses one of the two.',
      'integracao',
      'documentacao'
    ),
    (
      'Instagram and Facebook in the inbox',
      'Instagram and Messenger inbox is on Front desk or Operations, authorized in Channels. Publishing and comment-to-DM automations are Operations only. Start does not include networks besides WhatsApp.',
      'integracao',
      'documentacao'
    ),
    (
      'How to open and follow a support ticket',
      'Open a ticket in Settings › Support. The ChatZen assistant tries to resolve it from the knowledge base. If it cannot, a person from the team takes over. Confirm with “That solved it” or rate CSAT after it is resolved. To reopen, send another message on a resolved or closed ticket.',
      'duvida_uso',
      'faq'
    )
) as v(title, content, category, source)
where not exists (
  select 1 from public.support_kb k where k.title = v.title and k.locale = 'en'
);

-- ES
insert into public.support_kb (title, content, category, source, is_active, locale)
select v.title, v.content, v.category::public.support_ticket_categoria, v.source, true, 'es'
from (
  values
    (
      'Horario del local versus horario de la IA',
      'Son dos ajustes. El horario de atención está en Ajustes › Negocio (cuándo abre el local y la agenda ofrece turnos). El horario de la asistente está en Agente de IA: es cuando responde sola en WhatsApp, Instagram o Messenger. Fuera de su horario no conversa, aunque el local esté abierto — salvo que hayas activado el aviso fuera de horario. El follow-up también puede respetar el horario de la IA. Este ticket es soporte del producto ChatZen, no la asistente del inbox.',
      'duvida_uso',
      'faq'
    ),
    (
      'Cómo cancelar y usar la garantía de 7 días',
      'Cancela solo en el panel: Ajustes › Planes. El primer mes tiene garantía de 7 días: cancelar en esa ventana estorna en Stripe y WhatsApp Oficial, Instagram y Facebook se desconectan al momento. Después de la garantía, la cancelación vale al fin del ciclo ya pagado. El atraso tiene 7 días de tolerancia antes de desconectar canales oficiales. WhatsApp por QR no entra en esa desconexión. Después de cancelar, hay que autorizar de nuevo en Canales.',
      'cobranca',
      'faq'
    ),
    (
      'Plantillas Meta y la ventana de 24 horas en WhatsApp Oficial',
      'En WhatsApp Oficial el negocio solo inicia chat fuera de la ventana de 24 h con una plantilla aprobada por Meta. Las plantillas existen desde el plan Recepción (no Empezar). La ventana se abre cuando escribe el contacto; dentro, el inbox envía texto libre. Fuera, usa una plantilla aprobada. Meta cobra esa ventana en el número — no es la cuota de conversaciones de ChatZen. WhatsApp por QR no usa plantillas de Meta.',
      'integracao',
      'faq'
    ),
    (
      'Planes Empezar, Recepción y Operación',
      'ChatZen tiene tres planes mensuales. Empezar: WhatsApp (QR u Oficial), inbox y asistente de IA. Recepción: eso más Instagram y Facebook en el inbox, departamentos, rotación y plantillas Meta. Operación: Recepción más publicación y comentario-a-DM. Una conversación es una persona en un canal en el mes, no cada mensaje. Las tarifas de WhatsApp Oficial las cobra Meta aparte.',
      'cobranca',
      'documentacao'
    ),
    (
      'Garantía de 7 días',
      'El primer mes tiene garantía de 7 días. Cancela en Ajustes › Planes. Dentro de la ventana, Stripe estorna. Después, la cancelación cierra al fin del ciclo pagado. El atraso tiene 7 días de tolerancia antes de desconectar WhatsApp Oficial, Instagram y Facebook.',
      'cobranca',
      'documentacao'
    ),
    (
      'WhatsApp por QR versus WhatsApp Oficial',
      'Hay dos formas de conectar WhatsApp. Por QR: apunta la cámara del celular al QR en Canales; es lo más rápido. Oficial: necesita número y plantillas aprobadas por Meta; mensajes proactivos fuera de la ventana de 24 h requieren plantilla. Cada workspace usa uno de los dos.',
      'integracao',
      'documentacao'
    ),
    (
      'Instagram y Facebook en el inbox',
      'El inbox de Instagram y Messenger entra en Recepción u Operación, con autorización en Canales. Publicar y la automatización comentario-a-DM es solo Operación. Empezar no incluye redes aparte de WhatsApp.',
      'integracao',
      'documentacao'
    ),
    (
      'Cómo abrir y seguir un ticket de soporte',
      'Abre un ticket en Ajustes › Soporte. La asistente de ChatZen intenta resolverlo con la base de conocimiento. Si no puede, una persona del equipo toma el ticket. Confirma con “Esto lo resolvió” o evalúa el CSAT después de resuelto. Para reabrir, envía otro mensaje en un ticket resuelto o cerrado.',
      'duvida_uso',
      'faq'
    )
) as v(title, content, category, source)
where not exists (
  select 1 from public.support_kb k where k.title = v.title and k.locale = 'es'
);

insert into public.schema_manual_migrations (filename)
values ('20260916141000_support_kb_locale.sql')
on conflict (filename) do nothing;

notify pgrst, 'reload schema';
