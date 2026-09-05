import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { renderTemplate } from "@/lib/message-templates";
import {
  loadTemplate,
  deliverCustomerMessage,
  resolveConnectedWhatsAppPipe,
} from "@/lib/booking-confirmation.server";
import { parseContactChannel } from "@/lib/contact-channel";

/** Depois disso, perguntar "como foi o atendimento?" é pior do que não perguntar. */
const MAX_STALENESS_MS = 12 * 60 * 60 * 1000;
/** Tentativas de reagendamento quando o WhatsApp está desconectado. */
const MAX_DISCONNECT_RETRIES = 3;
const RETRY_DELAY_MS = 30 * 60 * 1000;

async function setStatus(surveyId: string, patch: Record<string, unknown>) {
  const { error } = await supabaseAdmin.from("csat_surveys").update(patch).eq("id", surveyId);
  if (error) console.warn("[csat] falha ao atualizar pesquisa:", surveyId, error.message);
}

async function canDeliverToContact(
  ownerId: string,
  contact: { channel?: string | null; phone?: string | null },
): Promise<boolean> {
  const channel = parseContactChannel(contact.channel);
  if (channel === "instagram" || channel === "facebook") {
    const platform = channel === "instagram" ? "instagram" : "facebook";
    const { data } = await supabaseAdmin
      .from("zernio_accounts")
      .select("id")
      .eq("owner_user_id", ownerId)
      .eq("platform", platform)
      .eq("status", "connected")
      .maybeSingle();
    return !!data;
  }
  return (await resolveConnectedWhatsAppPipe(ownerId)) != null;
}

/**
 * Envia a pesquisa de satisfação. Chamada pelo worker no job `csat_send`.
 *
 * Nunca lança por motivo de negócio (template desligado, WhatsApp caído,
 * conversa reaberta) — nesses casos marca a pesquisa e retorna. Lançar faria o
 * worker reprocessar até 5 vezes uma decisão que não vai mudar.
 */
export async function sendCsatSurvey(args: {
  surveyId: string;
  scheduledAt: string;
  attempts: number;
}): Promise<void> {
  const { surveyId, scheduledAt, attempts } = args;
  if (!surveyId) {
    console.warn("[csat] job sem survey_id no payload, ignorando");
    return;
  }

  const { data: survey, error } = await supabaseAdmin
    .from("csat_surveys")
    .select("id, owner_user_id, contact_id, status")
    .eq("id", surveyId)
    .maybeSingle();
  if (error) throw new Error(`csat: falha ao carregar pesquisa — ${error.message}`);
  if (!survey) {
    return;
  }

  if (survey.status !== "pending") return;

  const atrasoMs = Date.now() - new Date(scheduledAt).getTime();
  if (atrasoMs > MAX_STALENESS_MS) {
    await setStatus(surveyId, { status: "cancelled" });
    console.warn("[csat] pesquisa cancelada por atraso:", surveyId, `${Math.round(atrasoMs / 3600000)}h`);
    return;
  }

  const { data: contact } = await supabaseAdmin
    .from("contacts")
    .select("id, phone, kanban_column, channel, name")
    .eq("id", survey.contact_id)
    .maybeSingle();
  if (!contact || contact.kanban_column !== "resolved") {
    await setStatus(surveyId, { status: "cancelled" });
    return;
  }

  const tpl = await loadTemplate(survey.owner_user_id, "csat_survey");
  if (!tpl.enabled) {
    await setStatus(surveyId, { status: "cancelled" });
    return;
  }

  const ready = await canDeliverToContact(survey.owner_user_id, contact);
  if (!ready) {
    if (attempts >= MAX_DISCONNECT_RETRIES) {
      await setStatus(surveyId, { status: "expired" });
      return;
    }
    await supabaseAdmin
      .from("message_jobs")
      .update({
        status: "pending",
        scheduled_at: new Date(Date.now() + RETRY_DELAY_MS).toISOString(),
      })
      .eq("job_type", "csat_send")
      .eq("contact_id", survey.contact_id)
      .eq("status", "processing");
    return;
  }

  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("business_name")
    .eq("id", survey.owner_user_id)
    .maybeSingle();

  const vars = {
    cliente: ((contact as { name?: string }).name ?? "").split(" ")[0] ?? "",
    negocio: (profile as { business_name?: string } | null)?.business_name ?? "",
  };
  const text = renderTemplate(tpl.text, vars);

  const outcome = await deliverCustomerMessage({
    ownerUserId: survey.owner_user_id,
    contactId: survey.contact_id,
    phone: (contact.phone as string) ?? "",
    text,
    automationKey: "csat_survey",
    vars,
  });

  if (outcome === "unavailable") {
    if (attempts >= MAX_DISCONNECT_RETRIES) {
      await setStatus(surveyId, { status: "expired" });
      return;
    }
    await supabaseAdmin
      .from("message_jobs")
      .update({
        status: "pending",
        scheduled_at: new Date(Date.now() + RETRY_DELAY_MS).toISOString(),
      })
      .eq("job_type", "csat_send")
      .eq("contact_id", survey.contact_id)
      .eq("status", "processing");
    return;
  }

  if (outcome === "skipped") {
    await setStatus(surveyId, { status: "cancelled" });
    console.warn("[csat] pesquisa não enviada (modelo da Meta ou conversa ausente)");
    return;
  }

  await setStatus(surveyId, { status: "sent", sent_at: new Date().toISOString() });
}
