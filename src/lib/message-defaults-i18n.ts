import type { UiLocale } from "@/i18n/locales";
import { parseUiLocale } from "@/i18n/locales";
import { MESSAGE_DEFAULTS, type MessageKey } from "@/lib/message-defaults";

const EN: Record<MessageKey, string> = {
  welcome: "Hi! We got your message at {{negocio}} and we'll help you shortly. 😊",
  out_of_hours:
    "We're outside {{negocio}}'s assistant hours right now. We'll get back to you soon.",
  away:
    "We got your message at *{{negocio}}*, {{cliente}}! We're away right now — we'll reply as soon as we can. 🙏",
  transfer: "Got it! I'm handing you to a person on the team. Hang on a moment.",
  booking_confirmed:
    "Your booking at *{{negocio}}* is confirmed:\n\n" +
    "*{{data}} at {{hora}}*\n" +
    "{{servico}}\n" +
    "{{profissional}}\n\n" +
    "See you then! 😊",
  booking_rescheduled:
    "Your booking at *{{negocio}}* was *rescheduled*:\n\n" +
    "*{{data}} at {{hora}}*\n" +
    "{{servico}}\n" +
    "{{profissional}}\n\n" +
    "See you then! 😊",
  booking_cancelled:
    "Your booking at *{{negocio}}* was *cancelled*:\n\n" +
    "{{data}} at {{hora}}\n" +
    "{{servico}}\n\n" +
    "Want to book again? Just reply to this message.",
  csat_survey:
    "Hi {{cliente}}! How was the service at *{{negocio}}*?\n\n" +
    "Reply with a number from *1 to 5* — 1 is poor and 5 is excellent. 🙂",
  booking_reminder:
    "Hi {{cliente}}, tomorrow at {{hora}} you have *{{servico}}* at {{negocio}}. Can you confirm?",
};

const ES: Record<MessageKey, string> = {
  welcome: "¡Hola! Recibimos tu mensaje en {{negocio}} y ya te atendemos. 😊",
  out_of_hours:
    "Ahora estamos fuera del horario de la asistente de {{negocio}}. Te escribimos pronto.",
  away:
    "Recibimos tu mensaje en *{{negocio}}*, {{cliente}}! Ahora estamos ausentes — te respondemos en cuanto podamos. 🙏",
  transfer: "¡Listo! Te paso con una persona del equipo. Un momento.",
  booking_confirmed:
    "Tu turno en *{{negocio}}* quedó confirmado:\n\n" +
    "*{{data}} a las {{hora}}*\n" +
    "{{servico}}\n" +
    "{{profissional}}\n\n" +
    "¡Te esperamos! 😊",
  booking_rescheduled:
    "Tu turno en *{{negocio}}* fue *reprogramado*:\n\n" +
    "*{{data}} a las {{hora}}*\n" +
    "{{servico}}\n" +
    "{{profissional}}\n\n" +
    "¡Te esperamos! 😊",
  booking_cancelled:
    "Tu turno en *{{negocio}}* fue *cancelado*:\n\n" +
    "{{data}} a las {{hora}}\n" +
    "{{servico}}\n\n" +
    "Si quieres otro horario, responde este mensaje.",
  csat_survey:
    "Hola {{cliente}}! ¿Cómo te atendimos en *{{negocio}}*?\n\n" +
    "Responde con un número del *1 al 5* — 1 es pésimo y 5 es excelente. 🙂",
  booking_reminder:
    "Hola {{cliente}}, mañana a las {{hora}} tienes *{{servico}}* en {{negocio}}. ¿Confirmas?",
};

/** Texto padrão no idioma da secretária (chat_locale). Custom do dono ganha. */
export function defaultMessageText(key: MessageKey, locale?: UiLocale | string | null): string {
  const loc = parseUiLocale(locale);
  if (loc === "en") return EN[key];
  if (loc === "es") return ES[key];
  return MESSAGE_DEFAULTS[key].default;
}
