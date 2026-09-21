import type { UiLocale } from "@/i18n";
import { MARKETING_BENEFITS, RESULT_STRIP } from "@/features/marketing/benefits";
import { MARKETING_FAQ } from "@/features/marketing/faq";
import {
  CONVERSATION_EXPLAIN,
  CONVERSATION_QUOTA_NOTE,
  MARKETING_PLANS,
  META_FEE_NOTE,
  PLAN_ASSURANCES,
  PLAN_GUARANTEE_SEAL,
  type MarketingPlan,
} from "@/features/marketing/plans";

const MASS_HINT_EN =
  "Needs WhatsApp connected through Meta's official API; a QR link cannot send mass messages.";
const MASS_HINT_ES =
  "Requiere WhatsApp conectado por la API oficial de Meta; la conexión por QR no permite el envío masivo.";

const EXPLAIN_EN =
  "A conversation is one person who wrote to you that month, on one channel — not each message. If the same person sends 20 WhatsApp notes in September, that is 1 conversation. If they also write on Instagram, that is 2. A reminder you send that they don't reply to does not count. The counter resets on the 1st. That is the plan limit. Official WhatsApp 24-hour window fees are billed by Meta on the business number.";

const EXPLAIN_ES =
  "Una conversación es una persona que te escribió ese mes, en un canal — no cada mensaje. Si la misma persona manda 20 recados por WhatsApp en septiembre, es 1 conversación. Si también te escribe en Instagram, son 2. Un recordatorio que envías y no responden no cuenta. El contador se reinicia el día 1. Ese es el límite del plan. Las tarifas de ventana de 24 horas del WhatsApp Oficial las cobra Meta en el número de la empresa.";

const FAQ_EN: typeof MARKETING_FAQ = [
  {
    id: "agenda-sozinha",
    q: "Does the AI book the slot herself or only suggest times?",
    a: "She books for real. The assistant checks the staff calendar, offers a free slot and, when the customer confirms, writes the appointment. She respects opening hours and will not double-book. Customer confirmation is always asked before saving.",
  },
  {
    id: "tempo",
    q: "How long until the inbox is working?",
    a: "Onboarding takes about 5 minutes: connect WhatsApp (QR on the phone) and add services, staff and hours. The assistant then starts answering. Official WhatsApp follows the same flow if the Meta account is already ready; Meta approval, when it is still pending, is not part of those 5 minutes.",
  },
  {
    id: "o-que-e-conversa",
    q: "What counts as a conversation on the plan?",
    a: EXPLAIN_EN,
  },
  {
    id: "canais",
    q: "Which plans cover Instagram and Facebook?",
    a: "From Front desk. Start is WhatsApp only. On Front desk and Operations, WhatsApp, Instagram Direct and Facebook Messenger land in the same inbox and the same assistant covers all three. Publishing and comment replies live on Operations.",
  },
  {
    id: "redes",
    q: "Which networks does chatzen publish to?",
    a: "On Operations you publish and schedule to Facebook, Instagram, TikTok and YouTube, in formats like Feed, Reels, Stories, Carousel and Shorts. You can also reply to and hide comments on Instagram and Facebook, reply on YouTube, and set a keyword automation that DMs on Instagram and Facebook. TikTok does not expose comments via API.",
  },
  {
    id: "whatsapp-oficial",
    q: "Does chatzen work with Official WhatsApp?",
    a: "Yes. Every plan accepts Official WhatsApp (Meta API) or a QR connection. Official is the more stable path — approved templates, no “linked device” risk. QR is for testing on the phone. One number per workspace.",
  },
  {
    id: "envio-massa",
    q: "Can I send a message to several people at once?",
    a: "Yes. Mass messaging uses Meta's official API — Official WhatsApp and, on plans with social inbox, Instagram and Messenger. A QR link on the phone is not part of this: Meta only allows blasts through the official API, with approved WhatsApp templates.",
  },
  {
    id: "numero",
    q: "Do I need to change numbers?",
    a: "Not necessarily. Using your current number depends on how it is set up at Meta. The connection flow itself tells you what is needed in each case.",
  },
  {
    id: "agenda",
    q: "I already use another calendar. Can I keep it?",
    a: "You can start with the chatzen calendar in parallel. It organizes services, staff and slots created in chats. Specific integrations with external calendars can be reviewed as the operation needs them.",
  },
  {
    id: "equipe",
    q: "Can my team take over a chat?",
    a: "Yes. The assistant handles the start and the chat can be handed to a person or department when it needs a human, keeping the full history.",
  },
  {
    id: "controle",
    q: "Can I control what the AI says and when she replies?",
    a: "Yes. She replies from the services, staff, hours and facts you register, and you tune how she talks. The hours she covers are a separate setting from shop opening hours.",
  },
  {
    id: "meta",
    q: "Who pays Meta conversation fees?",
    a: "Official WhatsApp 24-hour window fees are billed by Meta on the business number. That is a different bill — on the chatzen plan, a conversation is a person who wrote to you that month, not each message and not Meta's window.",
  },
  {
    id: "garantia",
    q: "How does the 7-day guarantee work?",
    a: "In the first 7 days, cancel in Settings → Plans. The first month is refunded and access ends immediately. If you don't cancel, billing continues month to month.",
  },
  {
    id: "privacidade",
    q: "Are my data and customer chats protected?",
    a: "Each company runs in an isolated workspace. Access follows team permissions and data handling is described in the Privacy policy (Brazil's LGPD and, when the account is in Europe, the GDPR).",
  },
];

const FAQ_ES: typeof MARKETING_FAQ = [
  {
    id: "agenda-sozinha",
    q: "¿La IA agenda el horario sola o solo sugiere?",
    a: "Agenda de verdad. Consulta la agenda del profesional, ofrece un horario libre y, cuando el cliente confirma, guarda el turno. Respeta el horario de apertura y no marca encima de otro. Siempre pide confirmación antes de grabar.",
  },
  {
    id: "tempo",
    q: "¿Cuánto tarda en quedar el inbox funcionando?",
    a: "El onboarding lleva unos 5 minutos: conectar WhatsApp (QR en el celular) y cargar servicios, profesionales y horarios. Con eso la asistente ya atiende. WhatsApp Oficial sigue el mismo flujo si la cuenta de Meta ya está lista; la aprobación de Meta, cuando aún no existe, no entra en esos 5 minutos.",
  },
  {
    id: "o-que-e-conversa",
    q: "¿Qué cuenta como una conversación en el plan?",
    a: EXPLAIN_ES,
  },
  {
    id: "canais",
    q: "¿Qué planes atienden Instagram y Facebook?",
    a: "Desde Recepción. En Empezar el inbox es solo WhatsApp. En Recepción y Operación, WhatsApp, Instagram Direct y Facebook Messenger entran al mismo inbox y la misma asistente cubre los tres. Publicar y responder comentarios queda en Operación.",
  },
  {
    id: "redes",
    q: "¿En qué redes publica chatzen?",
    a: "En Operación publicas y programas en Facebook, Instagram, TikTok y YouTube, en formatos como Feed, Reels, Stories, Carrusel y Shorts. También puedes responder y ocultar comentarios en Instagram y Facebook, responder en YouTube y crear la automatización de palabra clave que envía DM en Instagram y Facebook. TikTok no expone comentarios por API.",
  },
  {
    id: "whatsapp-oficial",
    q: "¿chatzen funciona con WhatsApp Oficial?",
    a: "Sí. Todos los planes aceptan WhatsApp Oficial (API de Meta) o conexión por QR. El Oficial es el más estable — plantillas aprobadas y sin el riesgo de “dispositivo vinculado”. El QR sirve para probar en el celular. Vale 1 número por workspace.",
  },
  {
    id: "envio-massa",
    q: "¿Puedo enviar un mensaje a varias personas a la vez?",
    a: "Sí. El envío masivo usa la API oficial de Meta — WhatsApp Oficial y, en los planes con redes, Instagram y Messenger. La conexión por QR en el celular no entra: Meta solo autoriza disparos masivos por la API oficial, con plantillas aprobadas en WhatsApp.",
  },
  {
    id: "numero",
    q: "¿Necesito cambiar de número?",
    a: "No necesariamente. Usar el número actual depende de cómo esté configurado en Meta. El propio flujo de conexión indica lo que hace falta en cada caso.",
  },
  {
    id: "agenda",
    q: "Ya uso otra agenda. ¿Puedo seguir con ella?",
    a: "Puedes empezar usando la agenda de chatzen en paralelo. Organiza servicios, profesionales y horarios generados en las conversaciones. Integraciones específicas con agendas externas se evalúan según la operación.",
  },
  {
    id: "equipe",
    q: "¿Mi equipo puede tomar una conversación?",
    a: "Sí. La asistente cubre el inicio y la conversación puede pasar a una persona o departamento cuando se necesita a alguien, con todo el historial.",
  },
  {
    id: "controle",
    q: "¿Puedo controlar lo que dice la IA y cuándo responde?",
    a: "Sí. Responde a partir de los servicios, profesionales, horarios e información que cargas, y tú ajustas el modo de hablar. El horario en que atiende es una config aparte del horario de apertura del negocio.",
  },
  {
    id: "meta",
    q: "¿Quién paga las conversaciones de Meta?",
    a: "Las tarifas de ventana de 24 horas del WhatsApp Oficial las cobra Meta en el número de la empresa. Es otra cuenta — en el plan de chatzen, una conversación es una persona que te escribió en el mes, no cada mensaje ni la ventana de Meta.",
  },
  {
    id: "garantia",
    q: "¿Cómo funciona la garantía de 7 días?",
    a: "En los primeros 7 días, cancela en Ajustes → Planes. Te reembolsamos la primera mensualidad y el acceso termina de inmediato. Si no cancelas, el cobro sigue mes a mes.",
  },
  {
    id: "privacidade",
    q: "¿Mis datos y las conversaciones de los clientes están protegidos?",
    a: "Cada empresa opera en un workspace aislado. El acceso sigue los permisos del equipo y el tratamiento de datos está en la Política de privacidad (LGPD de Brasil y, si la cuenta es de Europa, el RGPD).",
  },
];

const BENEFITS_EN = [
  {
    ...MARKETING_BENEFITS[0],
    eyebrow: "Inbox",
    title: "Replies in seconds, even outside business hours",
    text: "The message lands on WhatsApp and the assistant already replies: she understands the ask, explains service, duration and price from what you registered. Your team is no longer tied to the phone. From Front desk she also covers Instagram Direct and Facebook Messenger, in the same inbox.",
    result: "No customer waiting for a reply.",
  },
  {
    ...MARKETING_BENEFITS[1],
    eyebrow: "Calendar",
    title: "She books it herself — and never double-books",
    text: "The assistant checks the staff calendar, offers a free slot, waits for the customer to confirm and only then writes the appointment. She respects opening hours and refuses a taken slot. Nobody on the team has to type.",
    result: "A slot on the calendar without going through your hands.",
  },
  {
    ...MARKETING_BENEFITS[2],
    eyebrow: "Team",
    title: "When a person is needed, the chat arrives ready",
    text: "Odd request, upset customer or a decision: the chat goes to the right person or department, with the full history. Round-robin routing automatically distributes conversations across agents, and the Kanban board shows what is still waiting.",
    result: "Handoff with context, no duplicated reply.",
  },
  {
    ...MARKETING_BENEFITS[3],
    eyebrow: "Follow-up",
    title: "Reminder before, satisfaction survey after",
    text: "As soon as the slot is booked, confirmation goes out and the reminder is scheduled before the visit. After the chat is resolved, the satisfaction survey goes out on WhatsApp on its own.",
    result: "Fewer no-shows, nobody repeating the same message.",
  },
  {
    ...MARKETING_BENEFITS[4],
    eyebrow: "Control",
    title: "You define what she is allowed to say",
    text: "Services, staff, hours, departments and brand voice are fully customizable to your business rules. The hours she replies are separate from shop hours, and you decide when she calls the team.",
    result: "Automatic without leaving your way of serving.",
  },
] as const;

const BENEFITS_ES = [
  {
    ...MARKETING_BENEFITS[0],
    eyebrow: "Atención",
    title: "Responde en segundos, aunque no estés en el local",
    text: "El mensaje llega a WhatsApp y la asistente ya responde: entiende el pedido, explica servicio, duración y precio a partir de lo que cargaste. Tu equipo ya no está atado al teléfono. Desde Recepción también atiende Instagram Direct y Facebook Messenger, en el mismo inbox.",
    result: "Ningún cliente esperando respuesta.",
  },
  {
    ...MARKETING_BENEFITS[1],
    eyebrow: "Agenda",
    title: "Ella misma agenda — y no marca encima de otro horario",
    text: "Consulta la agenda del profesional, ofrece un horario libre, espera la confirmación del cliente y recién entonces guarda el turno. Respeta el horario de apertura y rechaza un horario ocupado. Nadie del equipo tiene que teclear.",
    result: "Horario en la agenda sin pasar por tu mano.",
  },
  {
    ...MARKETING_BENEFITS[2],
    eyebrow: "Equipo",
    title: "Cuando se necesita al equipo, la conversación llega lista",
    text: "Pedido fuera de lo común, cliente molesto o un tema que pide decisión: la conversación va a la persona o el departamento correcto, con todo el historial. La rotación automática reparte los chats entre los agentes y el Kanban muestra lo que sigue en espera.",
    result: "Transferencia con contexto, sin respuesta duplicada.",
  },
  {
    ...MARKETING_BENEFITS[3],
    eyebrow: "Relación",
    title: "Recordatorio antes, encuesta de satisfacción después",
    text: "En cuanto se marca el horario, sale la confirmación y el recordatorio queda programado para antes de la visita. Cuando se cierra la conversación, la encuesta de satisfacción sale sola por WhatsApp.",
    result: "Menos faltas, sin que nadie repita el mensaje.",
  },
  {
    ...MARKETING_BENEFITS[4],
    eyebrow: "Control",
    title: "Tú defines lo que puede decir",
    text: "Servicios, profesionales, horarios, departamentos, datos del negocio y el modo de hablar los defines tú. El horario en que responde es aparte del de apertura, y tú decides cuándo llama al equipo.",
    result: "Automático sin salir de tu forma de atender.",
  },
] as const;

const RESULTS_EN = [
  "Slot booked without anyone typing",
  "Calendar without clashes",
  "Automatic confirmation and reminder",
  "Handoff with history",
] as const;

const RESULTS_ES = [
  "Horario marcado sin que nadie teclee",
  "Agenda sin conflicto",
  "Confirmación y recordatorio automáticos",
  "Transferencia con historial",
] as const;

const ASSURANCES_EN = [
  {
    title: "7-day guarantee",
    text: "Try it with real customers. We offer a 100% money-back guarantee on your first month.",
  },
  {
    title: "Monthly subscription",
    text: "Billed month to month, with the features of the plan you pick.",
  },
  {
    title: "Guided setup",
    text: "The setup guide walks through services, staff, hours and how to serve.",
  },
  {
    title: "You run the AI",
    text: "You define what she can say, when she replies and when she calls the team.",
  },
] as const;

const ASSURANCES_ES = [
  {
    title: "7 días de garantía",
    text: "Prueba con clientes reales. Si no te convence, te reembolsamos el 100% del primer mes.",
  },
  { title: "Suscripción mensual", text: "Cobro mes a mes, con los recursos del plan que elijas." },
  {
    title: "Configuración guiada",
    text: "La guía inicial lleva servicios, profesionales, horarios y el modo de atender.",
  },
  {
    title: "Tú mandas en la IA",
    text: "Defines lo que puede decir, cuándo responde y cuándo llama al equipo.",
  },
] as const;

const SEAL_EN = {
  title: "7-day guarantee",
  text: "We refund 100% of the first month if you are not satisfied.",
} as const;

const SEAL_ES = {
  title: "Garantía de 7 días",
  text: "Te reembolsamos el 100% de la primera mensualidad si no quedas satisfecho.",
} as const;

const PLANS_EN: MarketingPlan[] = [
  {
    ...MARKETING_PLANS[0],
    name: "Start",
    period: "/mo",
    audience: "WhatsApp only, on autopilot",
    blurb: "The assistant answers and books on your WhatsApp.",
    groups: [
      {
        label: "Inbox channels",
        items: [
          { text: "1 WhatsApp number (QR or Official)" },
          { text: "Mass messaging on Official WhatsApp", hint: MASS_HINT_EN },
          { text: "Instagram and Facebook", included: false },
        ],
      },
      {
        label: "AI assistant",
        items: [
          { text: "Replies on her own in the hours you set" },
          { text: "Books the slot during the chat" },
          { text: "Up to 500 conversations/month", hint: EXPLAIN_EN },
        ],
      },
      {
        label: "Calendar",
        items: [
          { text: "Instant confirmation and a reminder before the slot" },
          { text: "Satisfaction survey after the visit" },
        ],
      },
      {
        label: "Team",
        items: [{ text: "Access for 2 people" }],
      },
    ],
    cta: "Choose Start",
  },
  {
    ...MARKETING_PLANS[1],
    name: "Front desk",
    period: "/mo",
    audience: "WhatsApp, Instagram and Facebook",
    blurb: "The assistant covers all three channels. Publishing lives on Operations.",
    badge: "Most chosen",
    groups: [
      {
        label: "Inbox channels",
        items: [
          { text: "1 WhatsApp number (QR or Official)" },
          { text: "Instagram Direct and Facebook Messenger in the same inbox" },
          { text: "The AI assistant covers all three" },
          { text: "Mass messaging (WhatsApp, Instagram and Messenger)", hint: MASS_HINT_EN },
        ],
      },
      {
        label: "AI assistant",
        items: [
          { text: "Everything in Start" },
          { text: "Up to 1,000 conversations/month", hint: EXPLAIN_EN },
          { text: "Approved Meta templates" },
        ],
      },
      {
        label: "Team",
        items: [
          { text: "Access for 5 people" },
          { text: "Departments and handoff with history" },
          { text: "Round-robin routing across agents" },
        ],
      },
      {
        label: "Publishing and comments",
        items: [{ text: "Publish to Facebook, Instagram, TikTok and YouTube", included: false }],
      },
    ],
    cta: "Choose Front desk",
  },
  {
    ...MARKETING_PLANS[2],
    name: "Operations",
    period: "/mo",
    audience: "Three channels + social networks",
    blurb: "Inbox on all three channels and the networks published in the same place.",
    groups: [
      {
        label: "Inbox channels",
        items: [
          { text: "WhatsApp, Instagram Direct and Facebook Messenger in the same inbox" },
          { text: "The AI assistant covers all three" },
          { text: "Mass messaging (WhatsApp, Instagram and Messenger)", hint: MASS_HINT_EN },
        ],
      },
      {
        label: "Publishing",
        items: [
          { text: "Publish and schedule to Facebook, Instagram, TikTok and YouTube" },
          { text: "Feed, Reels, Stories, Carousel and Shorts" },
        ],
      },
      {
        label: "Comments",
        items: [
          { text: "Reply to Instagram, Facebook and YouTube comments" },
          { text: "Hide a comment and reply in DM (Instagram and Facebook)" },
          { text: "Commented the keyword, gets a DM (Instagram and Facebook)" },
        ],
      },
      {
        label: "Team and AI",
        items: [
          { text: "Everything in Front desk" },
          { text: "Access for 10 people" },
          { text: "Up to 1,500 conversations/month", hint: EXPLAIN_EN },
        ],
      },
    ],
    cta: "Choose Operations",
  },
];

const PLANS_ES: MarketingPlan[] = [
  {
    ...MARKETING_PLANS[0],
    name: "Empezar",
    period: "/mes",
    audience: "Solo WhatsApp, en automático",
    blurb: "La asistente atiende y agenda en tu WhatsApp.",
    groups: [
      {
        label: "Canales de atención",
        items: [
          { text: "1 número de WhatsApp (QR u Oficial)" },
          { text: "Envío masivo en WhatsApp Oficial", hint: MASS_HINT_ES },
          { text: "Instagram y Facebook", included: false },
        ],
      },
      {
        label: "Asistente de IA",
        items: [
          { text: "Responde sola en el horario que definas" },
          { text: "Agenda el horario durante la conversación" },
          { text: "Hasta 500 conversaciones/mes", hint: EXPLAIN_ES },
        ],
      },
      {
        label: "Agenda",
        items: [
          { text: "Confirmación al momento y recordatorio antes del horario" },
          { text: "Encuesta de satisfacción después de la atención" },
        ],
      },
      {
        label: "Equipo",
        items: [{ text: "Acceso para 2 personas" }],
      },
    ],
    cta: "Quiero Empezar",
  },
  {
    ...MARKETING_PLANS[1],
    name: "Recepción",
    period: "/mes",
    audience: "WhatsApp, Instagram y Facebook",
    blurb: "La asistente atiende en los tres canales. Publicar en redes queda en Operación.",
    badge: "El más elegido",
    groups: [
      {
        label: "Canales de atención",
        items: [
          { text: "1 número de WhatsApp (QR u Oficial)" },
          { text: "Instagram Direct y Facebook Messenger en el mismo inbox" },
          { text: "La asistente de IA atiende en los tres" },
          { text: "Envío masivo (WhatsApp, Instagram y Messenger)", hint: MASS_HINT_ES },
        ],
      },
      {
        label: "Asistente de IA",
        items: [
          { text: "Todo de Empezar" },
          { text: "Hasta 1.000 conversaciones/mes", hint: EXPLAIN_ES },
          { text: "Plantillas aprobadas de Meta" },
        ],
      },
      {
        label: "Equipo",
        items: [
          { text: "Acceso para 5 personas" },
          { text: "Departamentos y transferencia con historial" },
          { text: "Rotación automática entre agentes" },
        ],
      },
      {
        label: "Publicaciones y comentarios",
        items: [{ text: "Publicar en Facebook, Instagram, TikTok y YouTube", included: false }],
      },
    ],
    cta: "Quiero Recepción",
  },
  {
    ...MARKETING_PLANS[2],
    name: "Operación",
    period: "/mes",
    audience: "Tres canales + redes sociales",
    blurb: "Atención en los tres canales y las redes publicadas en el mismo lugar.",
    groups: [
      {
        label: "Canales de atención",
        items: [
          { text: "WhatsApp, Instagram Direct y Facebook Messenger en el mismo inbox" },
          { text: "La asistente de IA atiende en los tres" },
          { text: "Envío masivo (WhatsApp, Instagram y Messenger)", hint: MASS_HINT_ES },
        ],
      },
      {
        label: "Publicaciones",
        items: [
          { text: "Publicar y programar en Facebook, Instagram, TikTok y YouTube" },
          { text: "Feed, Reels, Stories, Carrusel y Shorts" },
        ],
      },
      {
        label: "Comentarios",
        items: [
          { text: "Responder comentarios de Instagram, Facebook y YouTube" },
          { text: "Ocultar comentario y responder en privado (Instagram y Facebook)" },
          { text: "Comentó la palabra clave, recibe DM (Instagram y Facebook)" },
        ],
      },
      {
        label: "Equipo e IA",
        items: [
          { text: "Todo de Recepción" },
          { text: "Acceso para 10 personas" },
          { text: "Hasta 1.500 conversaciones/mes", hint: EXPLAIN_ES },
        ],
      },
    ],
    cta: "Quiero Operación",
  },
];

const NOTE_EN =
  "A conversation is a person who wrote to you this month, on the same channel. The same person all month counts as 1. Someone who writes on WhatsApp and Instagram counts as 2. A reminder you send that the customer does not reply to does not count. The counter resets on the 1st.";
const NOTE_ES =
  "Una conversación es una persona que te escribió este mes, en el mismo canal. La misma persona todo el mes cuenta 1. Quien habla por WhatsApp y por Instagram cuenta 2. Un recordatorio que envías y el cliente no responde no entra. El contador se reinicia el día 1.";

const META_EN =
  "Official WhatsApp conversation fees are billed directly by Meta — that is a different bill, not the plan limit.";
const META_ES =
  "Las tarifas de conversaciones del WhatsApp Oficial las cobra Meta — es otra cuenta, no el límite del plan.";

export function landingFaq(locale: UiLocale) {
  if (locale === "en") return FAQ_EN;
  if (locale === "es") return FAQ_ES;
  return MARKETING_FAQ;
}

export function landingBenefits(locale: UiLocale) {
  if (locale === "en") return BENEFITS_EN;
  if (locale === "es") return BENEFITS_ES;
  return MARKETING_BENEFITS;
}

export function landingResults(locale: UiLocale) {
  if (locale === "en") return RESULTS_EN;
  if (locale === "es") return RESULTS_ES;
  return RESULT_STRIP;
}

export function landingAssurances(locale: UiLocale) {
  if (locale === "en") return ASSURANCES_EN;
  if (locale === "es") return ASSURANCES_ES;
  return PLAN_ASSURANCES;
}

export function landingPlans(locale: UiLocale): MarketingPlan[] {
  if (locale === "en") return PLANS_EN;
  if (locale === "es") return PLANS_ES;
  return MARKETING_PLANS;
}

export function landingSeal(locale: UiLocale) {
  if (locale === "en") return SEAL_EN;
  if (locale === "es") return SEAL_ES;
  return PLAN_GUARANTEE_SEAL;
}

export function landingQuotaNote(locale: UiLocale) {
  if (locale === "en") return NOTE_EN;
  if (locale === "es") return NOTE_ES;
  return CONVERSATION_QUOTA_NOTE;
}

export function landingMetaNote(locale: UiLocale) {
  if (locale === "en") return META_EN;
  if (locale === "es") return META_ES;
  return META_FEE_NOTE;
}

export function landingConversationExplain(locale: UiLocale) {
  if (locale === "en") return EXPLAIN_EN;
  if (locale === "es") return EXPLAIN_ES;
  return CONVERSATION_EXPLAIN;
}

/** Título e descrição do buscador. Sem isto, /en e /es indexam em português. */
export function landingSeo(locale: UiLocale): { title: string; description: string } {
  if (locale === "en") {
    return {
      title: "chatzen — the operating system for your WhatsApp",
      description:
        "chatzen brings chats, calendar and team into one smart inbox for your business WhatsApp, Instagram and Facebook.",
    };
  }
  if (locale === "es") {
    return {
      title: "chatzen — el sistema operativo de tu WhatsApp",
      description:
        "chatzen reúne conversaciones, agenda y equipo en un solo panel inteligente para tu WhatsApp, Instagram y Facebook de empresa.",
    };
  }
  return {
    title: "chatzen — Sistema operacional do seu WhatsApp",
    description:
      "chatzen centraliza conversas, agenda e equipe num único painel inteligente para o seu WhatsApp comercial.",
  };
}
