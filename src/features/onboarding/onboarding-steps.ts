export const ONBOARDING_STEP_STORAGE_KEY = "zf:onboarding-step";
export const ONBOARDING_OAUTH_RETURN_KEY = "zf:onboarding-oauth";

export const ONBOARDING_STEP_IDS = [
  "welcome",
  "identity",
  "business_hours",
  "contact",
  "whatsapp",
  "whatsapp_avisos",
  "instagram",
  "messenger",
  "ai_personality",
  "ai_hours",
  "ai_transfer",
  "services",
  "scheduling",
  "ai_followup",
  "team",
  "tour",
  "finish",
] as const;

export type OnboardingStepId = (typeof ONBOARDING_STEP_IDS)[number];

export type OnboardingStepDef = {
  id: OnboardingStepId;
  label: string;
  optional: boolean;
  what: string;
  why: string;
  how: string;
};

export const ONBOARDING_STEPS: OnboardingStepDef[] = [
  {
    id: "welcome",
    label: "Bem-vindo",
    optional: false,
    what: "Um mapa do chatzen: o que cada área faz e o que você vai configurar agora.",
    why: "Sem esse mapa, as telas parecem soltas. Com ele, cada passo seguinte faz sentido.",
    how: "Leia os blocos. Nada é salvo aqui — é só orientação.",
  },
  {
    id: "identity",
    label: "Seu negócio",
    optional: false,
    what: "Nome do negócio e o segmento (tipo de empresa). Isso escolhe tom e perguntas da IA.",
    why: "A IA usa o nome nas conversas. Ela marca horário — quem atende é o profissional. Em saúde e jurídico ela não dá conselho clínico nem parecer.",
    how: "Preencha o nome, escolha o segmento mais próximo e avance. Depois: Configurações → Negócio.",
  },
  {
    id: "business_hours",
    label: "Horário da loja",
    optional: false,
    what: "Quando a empresa está aberta para atender e agendar — o horário de funcionamento.",
    why: "Agenda, profissionais e o que a IA diz sobre “estamos abertos?” usam ESTE horário. Não é o horário da IA.",
    how: "Marque os dias e os intervalos. O fuso vale para o Brasil todo — escolha o da sua cidade.",
  },
  {
    id: "contact",
    label: "Contato e boas-vindas",
    optional: true,
    what: "Endereço, telefone, site e a mensagem automática do primeiro contato.",
    why: "A IA pode informar esses dados quando o cliente perguntar. A boas-vindas só entra se a IA estiver desligada.",
    how: "Preencha o que quiser. Pule o que ainda não tiver — dá para completar depois.",
  },
  {
    id: "whatsapp",
    label: "WhatsApp",
    optional: false,
    what: "Ligar o número que vai receber e enviar mensagens no chatzen.",
    why: "Sem um canal conectado, Conversas fica vazio. Um número por workspace.",
    how: "Conecte o WhatsApp oficial da Meta (recomendado) ou o QR do celular. Precisa de um dos dois para continuar.",
  },
  {
    id: "whatsapp_avisos",
    label: "Avisos no WhatsApp",
    optional: true,
    what: "Pedir à Meta para analisar os textos de confirmação, lembrete e pesquisa.",
    why: "Sem isso, esses avisos só saem se o cliente acabou de falar. A análise costuma levar algumas horas.",
    how: "Revise os textos (já vêm prontos) e peça a análise. Pode pular e fazer depois em Mensagens.",
  },
  {
    id: "instagram",
    label: "Instagram Direct",
    optional: true,
    what: "Ligar o Direct no mesmo inbox das Conversas.",
    why: "Quem manda mensagem no Instagram aparece junto com o WhatsApp, na mesma fila.",
    how: "Conecte a conta. Pode pular e fazer depois em Integrações.",
  },
  {
    id: "messenger",
    label: "Messenger",
    optional: true,
    what: "Ligar a Página do Facebook no mesmo inbox das Conversas.",
    why: "Mensagens da Página entram na mesma fila de atendimento.",
    how: "Conecte a Página. Pode pular e fazer depois em Integrações.",
  },
  {
    id: "ai_personality",
    label: "Personalidade da IA",
    optional: false,
    what: "Nome, tom de voz e se a IA se apresenta pelo nome do negócio.",
    why: "É a primeira impressão do cliente. O segmento já sugeriu um padrão — ajuste se quiser.",
    how: "Ligue o agente, escolha nome e tom. Instruções extras são opcionais (regras específicas do seu ramo).",
  },
  {
    id: "ai_hours",
    label: "Horário da IA",
    optional: false,
    what: "Quando o robô responde sozinho. É INDEPENDENTE do horário da loja.",
    why: "Loja 9h–18h e IA 24h é comum: de noite o robô atende e de dia a equipe assume. Ou o contrário.",
    how: "Defina os dias da IA. Pode copiar o horário da loja ou deixar 24h. A mensagem fora do horário é opcional.",
  },
  {
    id: "ai_transfer",
    label: "Passar para humano",
    optional: false,
    what: "Quando a IA para e um atendente assume a conversa.",
    why: "Reclamação, “quero falar com alguém” ou muitas mensagens sem resolver não podem ficar só com o robô.",
    how: "Ajuste as palavras-chave e depois de quantas mensagens transferir. A equipe vê isso em Conversas.",
  },
  {
    id: "services",
    label: "Serviços",
    optional: true,
    what: "O que vocês vendem ou realizam — os serviços que vocês oferecem.",
    why: "A agenda e a IA só marcam o que estiver cadastrado aqui. Preço e fotos são por serviço.",
    how: "Cadastre os seus. Depois edite em Serviços.",
  },
  {
    id: "scheduling",
    label: "Agendamento",
    optional: true,
    what: "Se a IA pode marcar, remarcar ou cancelar horários sozinha.",
    why: "Sem isso, a IA só conversa. Com isso, ela consulta a Agenda e confirma com o cliente.",
    how: "Ligue se quiser automação. Escolha quais serviços ela pode agendar e a antecedência mínima.",
  },
  {
    id: "ai_followup",
    label: "Resgate de leads",
    optional: true,
    what: "A IA volta a puxar quem tinha interesse real e sumiu, ou quem faltou ao horário.",
    why: "Sem isso, lead frio some do Kanban e ninguém cobra. Só persegue quem demonstrou interesse.",
    how: "Ligue se quiser; ajuste tentativas e horas. Depois: Agente IA.",
  },
  {
    id: "team",
    label: "Atendentes",
    optional: true,
    what: "Convidar quem vai atender. Manager configura; agente só atende.",
    why: "Conversas podem ir para a pessoa certa (rodízio, departamento). Sozinho, você é o único atendente.",
    how: "Convide se já tiver time. Senão pule — Configurações → Atendentes depois.",
  },
  {
    id: "tour",
    label: "O que mais existe",
    optional: true,
    what: "Profissionais da agenda, departamentos, mensagens prontas, redes sociais e o Kanban.",
    why: "Nada disso é obrigatório para começar, mas é aí que o sistema fica completo.",
    how: "Leia onde cada coisa mora. Depois do guia, o menu lateral leva a todas elas.",
  },
  {
    id: "finish",
    label: "Pronto",
    optional: false,
    what: "Confirmar que o essencial está feito e abrir Conversas.",
    why: "Isso marca o guia como concluído. Você pode voltar pelo Dashboard, em Refazer guia inicial.",
    how: "Revise o resumo e entre no sistema. Ajustes finos ficam nas telas de Configurações.",
  },
];

export function stepIndex(id: OnboardingStepId): number {
  return ONBOARDING_STEP_IDS.indexOf(id);
}

export function clampStepIndex(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(Math.max(Math.trunc(n), 0), ONBOARDING_STEP_IDS.length - 1);
}

export function readStoredStepIndex(): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = window.localStorage.getItem(ONBOARDING_STEP_STORAGE_KEY);
    if (raw == null) return 0;
    if ((ONBOARDING_STEP_IDS as readonly string[]).includes(raw)) {
      return stepIndex(raw as OnboardingStepId);
    }
    return clampStepIndex(Number(raw));
  } catch {
    return 0;
  }
}

export function writeStoredStepIndex(index: number) {
  if (typeof window === "undefined") return;
  try {
    const i = clampStepIndex(index);
    window.localStorage.setItem(ONBOARDING_STEP_STORAGE_KEY, ONBOARDING_STEP_IDS[i]);
  } catch {
    /* ignore quota / private mode */
  }
}

export function onboardingStepAfterOAuth(
  platform: string,
): OnboardingStepId | null {
  if (platform === "whatsapp") return "whatsapp_avisos";
  if (platform === "instagram") return "instagram";
  if (platform === "facebook") return "messenger";
  return null;
}

export function markOnboardingOAuthReturn() {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(ONBOARDING_OAUTH_RETURN_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function consumeOnboardingOAuthReturn(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const hit = window.sessionStorage.getItem(ONBOARDING_OAUTH_RETURN_KEY) === "1";
    if (hit) window.sessionStorage.removeItem(ONBOARDING_OAUTH_RETURN_KEY);
    return hit;
  } catch {
    return false;
  }
}

export type OnboardingStepContext = {
  officialWhatsAppConnected: boolean;
  /** Recepção e Operação: Direct e Messenger no inbox. */
  inboxSocial: boolean;
};

export function stepVisible(id: OnboardingStepId, ctx: OnboardingStepContext): boolean {
  if (id === "whatsapp_avisos") return ctx.officialWhatsAppConnected;
  if (id === "instagram" || id === "messenger") return ctx.inboxSocial;
  return true;
}

/** Sem WhatsApp ligado, o guia não avança além deste passo (salvo revisão). */
export function clampOnboardingToWhatsApp(input: {
  step: number;
  reviewMode: boolean;
  whatsappConnected: boolean;
}): number {
  if (input.reviewMode || input.whatsappConnected) return input.step;
  const wa = stepIndex("whatsapp");
  return input.step > wa ? wa : input.step;
}

export function adjacentStepIndex(
  from: number,
  dir: 1 | -1,
  ctx: OnboardingStepContext,
): number {
  let i = from + dir;
  while (i >= 0 && i < ONBOARDING_STEP_IDS.length) {
    if (stepVisible(ONBOARDING_STEP_IDS[i], ctx)) return i;
    i += dir;
  }
  return from;
}
