export type MarketingPlanId = "comecar" | "recepcao" | "clinica";

/** `included: false` mostra o item apagado — é o que deixa claro o que o plano não cobre. */
export type PlanFeature = { text: string; included?: false; hint?: string };

export type PlanFeatureGroup = { label: string; items: PlanFeature[] };

export type MarketingPlan = {
  id: MarketingPlanId;
  name: string;
  price: number;
  period: string;
  audience: string;
  blurb: string;
  featured?: boolean;
  badge?: string;
  groups: PlanFeatureGroup[];
  cta: string;
};

/** Texto do ? nos planos e da FAQ. */
export const CONVERSATION_EXPLAIN =
  "Uma conversa é uma pessoa que te escreveu naquele mês, em um canal — não cada mensagem. Se a mesma pessoa manda 20 recados no WhatsApp em setembro, isso é 1 conversa. Se ela também te chama no Instagram, são 2. Um lembrete que você envia e ela não responde não conta. O contador zera no dia 1º. Esse é o limite do plano. As tarifas de janela de 24 horas do WhatsApp Oficial a Meta cobra à parte, no número da empresa.";

export const MASS_BROADCAST_HINT =
  "Requer WhatsApp conectado pela API oficial da Meta; conexão por QR não permite envio em massa.";

export const MARKETING_PLANS: MarketingPlan[] = [
  {
    id: "comecar",
    name: "Começar",
    price: 197,
    period: "/mês",
    audience: "Só WhatsApp, no automático",
    blurb: "A secretária atende e marca horário no seu WhatsApp.",
    groups: [
      {
        label: "Canais de atendimento",
        items: [
          { text: "1 número de WhatsApp (QR ou Oficial)" },
          { text: "Envio em massa no WhatsApp Oficial", hint: MASS_BROADCAST_HINT },
          { text: "Instagram e Facebook", included: false },
        ],
      },
      {
        label: "Secretária de IA",
        items: [
          { text: "Responde sozinha no horário que você definir" },
          { text: "Marca o horário na agenda durante a conversa" },
          { text: "Até 500 conversas/mês", hint: CONVERSATION_EXPLAIN },
        ],
      },
      {
        label: "Agenda",
        items: [
          { text: "Confirmação na hora e lembrete antes do horário" },
          { text: "Pesquisa de satisfação depois do atendimento" },
        ],
      },
      {
        label: "Equipe",
        items: [{ text: "Acesso para 2 pessoas" }],
      },
    ],
    cta: "Quero o Começar",
  },
  {
    id: "recepcao",
    name: "Recepção",
    price: 297,
    period: "/mês",
    audience: "WhatsApp, Instagram e Facebook",
    blurb: "A secretária atende nos três canais. Publicação nas redes fica no Operação.",
    featured: true,
    badge: "Mais escolhido",
    groups: [
      {
        label: "Canais de atendimento",
        items: [
          { text: "1 número de WhatsApp (QR ou Oficial)" },
          { text: "Instagram Direct e Facebook Messenger no mesmo inbox" },
          { text: "A secretária de IA atende nos três" },
          { text: "Envio em massa (WhatsApp, Instagram e Messenger)", hint: MASS_BROADCAST_HINT },
        ],
      },
      {
        label: "Secretária de IA",
        items: [
          { text: "Tudo do Começar" },
          { text: "Até 1.000 conversas/mês", hint: CONVERSATION_EXPLAIN },
          { text: "Templates aprovados da Meta" },
        ],
      },
      {
        label: "Equipe",
        items: [
          { text: "Acesso para 5 pessoas" },
          { text: "Departamentos e transferência com histórico" },
          { text: "Rodízio automático entre atendentes" },
        ],
      },
      {
        label: "Publicações e comentários",
        items: [
          { text: "Publicar no Facebook, Instagram, TikTok e YouTube", included: false },
        ],
      },
    ],
    cta: "Começar o Recepção",
  },
  {
    id: "clinica",
    name: "Operação",
    price: 497,
    period: "/mês",
    audience: "Três canais + redes sociais",
    blurb: "Atendimento nos três canais e as redes publicadas no mesmo lugar.",
    groups: [
      {
        label: "Canais de atendimento",
        items: [
          { text: "WhatsApp, Instagram Direct e Facebook Messenger no mesmo inbox" },
          { text: "A secretária de IA atende nos três" },
          { text: "Envio em massa (WhatsApp, Instagram e Messenger)", hint: MASS_BROADCAST_HINT },
        ],
      },
      {
        label: "Publicações",
        items: [
          { text: "Publicar e agendar no Facebook, Instagram, TikTok e YouTube" },
          { text: "Feed, Reels, Stories, Carrossel e Shorts" },
        ],
      },
      {
        label: "Comentários",
        items: [
          { text: "Responder comentários do Instagram, Facebook e YouTube" },
          { text: "Ocultar comentário e responder no privado (Instagram e Facebook)" },
          { text: "Comentou a palavra-chave, recebe DM (Instagram e Facebook)" },
        ],
      },
      {
        label: "Equipe e IA",
        items: [
          { text: "Tudo do Recepção" },
          { text: "Acesso para 10 pessoas" },
          { text: "Até 1.500 conversas/mês", hint: CONVERSATION_EXPLAIN },
        ],
      },
    ],
    cta: "Começar a Operação",
  },
];

export const PLAN_GUARANTEE = "7 dias de garantia na primeira mensalidade";

/** Faixa no card, na hora do clique. */
export const PLAN_GUARANTEE_SEAL = {
  title: "Garantia de 7 dias",
  text: "Devolvemos 100% da primeira mensalidade se não ficar satisfeito.",
} as const;

/** Resumo curto no card de uso e na nota abaixo dos planos. */
export const CONVERSATION_QUOTA_NOTE =
  "Uma conversa é uma pessoa que te escreveu neste mês, no mesmo canal. A mesma pessoa o mês inteiro conta 1. Quem fala no WhatsApp e no Instagram conta 2. Lembrete que você envia e o cliente não responde não entra. O contador zera no dia 1º.";

export const META_FEE_NOTE =
  "As tarifas de conversas do WhatsApp Oficial são cobradas diretamente pela Meta — isso é outra conta, não o limite do plano.";

/** Reversão de risco ao lado dos planos. Cada item precisa se sustentar nos Termos de uso. */
export const PLAN_ASSURANCES = [
  {
    title: "7 dias de garantia",
    text: "Teste com clientes reais. Se não fizer sentido, a primeira mensalidade volta.",
  },
  {
    title: "Assinatura mensal",
    text: "Cobrança recorrente mês a mês, com os recursos do plano que você escolher.",
  },
  {
    title: "Configuração guiada",
    text: "O guia inicial conduz serviços, profissionais, horários e o jeito de atender.",
  },
  {
    title: "Você manda na IA",
    text: "Você define o que ela pode dizer, quando responde e quando chama a equipe.",
  },
] as const;

export function formatBrl(n: number): string {
  return n.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  });
}
