export type MarketingPlanId = "comecar" | "recepcao" | "clinica";

/** `included: false` mostra o item apagado — é o que deixa claro o que o plano não cobre. */
export type PlanFeature = { text: string; included?: false };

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
          { text: "Instagram e Facebook", included: false },
        ],
      },
      {
        label: "Secretária de IA",
        items: [
          { text: "Responde sozinha no horário que você definir" },
          { text: "Marca o horário na agenda durante a conversa" },
          { text: "Até 1.500 conversas/mês" },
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
    cta: "Quero este plano",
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
          { text: "1 WhatsApp Oficial (API da Meta)" },
          { text: "Instagram Direct e Facebook Messenger no mesmo inbox" },
          { text: "A secretária de IA atende nos três" },
        ],
      },
      {
        label: "Secretária de IA",
        items: [
          { text: "Tudo do Começar" },
          { text: "Até 5.000 conversas/mês" },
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
    cta: "Quero este plano",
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
          { text: "Até 10.000 conversas/mês" },
        ],
      },
    ],
    cta: "Quero este plano",
  },
];

export const PLAN_GUARANTEE = "7 dias de garantia na primeira mensalidade";
export const META_FEE_NOTE =
  "As tarifas de conversas do WhatsApp Oficial são cobradas diretamente pela Meta.";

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
