import { describe, expect, it } from "vitest";
import { CONVERSATION_EXPLAIN, CONVERSATION_QUOTA_NOTE, MARKETING_PLANS, PLAN_GUARANTEE_SEAL, type MarketingPlanId } from "@/features/marketing/plans";
import { MARKETING_FAQ } from "@/features/marketing/faq";
import {
  capabilitiesForPlan,
  limitsForPlan,
  normalizeProductPlan,
  PLAN_DEFINITIONS,
  PRODUCT_PLAN_LABELS,
  type ProductPlanId,
} from "@/lib/workspace-plan";
import { planThatUnlocks, suggestedPlanForNeed, type UpgradeNeed } from "@/lib/plan-upgrade";

function marketingToProduct(id: MarketingPlanId): ProductPlanId {
  return id === "clinica" ? "operacao" : id;
}

function included(planId: MarketingPlanId, fragment: string): boolean {
  const plan = MARKETING_PLANS.find((p) => p.id === planId);
  if (!plan) throw new Error(`plano de marketing ausente: ${planId}`);
  const item = plan.groups.flatMap((g) => g.items).find((i) => i.text.includes(fragment));
  if (!item) throw new Error(`item "${fragment}" ausente em ${planId}`);
  return item.included !== false;
}

describe("catálogo da LP = planos do produto", () => {
  it("a LP tem os 3 planos com nome, preço e id mapeável", () => {
    expect(MARKETING_PLANS.map((p) => [p.id, p.name, p.price])).toEqual([
      ["comecar", "Começar", 197],
      ["recepcao", "Recepção", 297],
      ["clinica", "Operação", 497],
    ]);
    expect(marketingToProduct("clinica")).toBe("operacao");
    expect(PRODUCT_PLAN_LABELS.operacao).toBe("Operação");
  });

  it("legado trial/starter/pro/enterprise vira Começar", () => {
    for (const raw of [null, undefined, "trial", "starter", "pro", "enterprise", "clinica"]) {
      expect(normalizeProductPlan(raw)).toBe("comecar");
    }
    expect(normalizeProductPlan("recepcao")).toBe("recepcao");
    expect(normalizeProductPlan("operacao")).toBe("operacao");
  });

  it("assentos e conversas da LP batem com os limites do produto", () => {
    expect(limitsForPlan("comecar")).toEqual({ maxSeats: 2, maxConversationsMonth: 500 });
    expect(limitsForPlan("recepcao")).toEqual({ maxSeats: 5, maxConversationsMonth: 1000 });
    expect(limitsForPlan("operacao")).toEqual({ maxSeats: 10, maxConversationsMonth: 1500 });

    expect(included("comecar", "500 conversas")).toBe(true);
    expect(included("comecar", "2 pessoas")).toBe(true);
    expect(included("recepcao", "1.000 conversas")).toBe(true);
    expect(included("recepcao", "5 pessoas")).toBe(true);
    expect(included("clinica", "10 pessoas")).toBe(true);
    expect(included("clinica", "1.500 conversas")).toBe(true);
    expect(
      MARKETING_PLANS.flatMap((plan) => plan.groups.flatMap((group) => group.items)).some((item) =>
        item.text.includes("uma pessoa que falou"),
      ),
    ).toBe(false);
    expect(CONVERSATION_QUOTA_NOTE).toMatch(/pessoa que te escreveu/);
    expect(CONVERSATION_QUOTA_NOTE).toMatch(/zera no dia 1/);

    const faq = MARKETING_FAQ.find((item) => item.id === "o-que-e-conversa");
    expect(faq?.q).toMatch(/conversa/);
    expect(faq?.a).toMatch(/não cada mensagem/i);
    expect(faq?.a).toMatch(/Instagram, são 2/);
    const conversationItem = MARKETING_PLANS[0].groups
      .flatMap((group) => group.items)
      .find((item) => item.text.includes("500 conversas"));
    expect(conversationItem?.hint).toBe(CONVERSATION_EXPLAIN);
    expect(faq?.a).toBe(CONVERSATION_EXPLAIN);
    expect(MARKETING_FAQ.find((item) => item.id === "envio-massa")?.a).toMatch(/API oficial da Meta/);
  });

  it("canais da LP batem com as capabilities", () => {
    const comecar = capabilitiesForPlan("comecar");
    const recepcao = capabilitiesForPlan("recepcao");
    const operacao = capabilitiesForPlan("operacao");

    expect(included("comecar", "WhatsApp (QR ou Oficial)")).toBe(true);
    expect(comecar.chat_whatsapp_qr).toBe(true);
    expect(comecar.chat_whatsapp_cloud).toBe(true);

    expect(included("comecar", "Instagram e Facebook")).toBe(false);
    expect(comecar.chat_instagram).toBe(false);
    expect(comecar.chat_messenger).toBe(false);

    expect(included("recepcao", "WhatsApp (QR ou Oficial)")).toBe(true);
    expect(recepcao.chat_whatsapp_cloud).toBe(true);
    expect(recepcao.chat_whatsapp_qr).toBe(true);

    expect(included("recepcao", "Instagram Direct e Facebook Messenger")).toBe(true);
    expect(recepcao.chat_instagram).toBe(true);
    expect(recepcao.chat_messenger).toBe(true);

    expect(included("recepcao", "Publicar no Facebook, Instagram, TikTok e YouTube")).toBe(false);
    expect(recepcao.publish_social).toBe(false);
    expect(recepcao.comment_to_dm).toBe(false);

    expect(included("clinica", "Publicar e agendar")).toBe(true);
    expect(included("clinica", "Comentou a palavra-chave")).toBe(true);
    expect(operacao.publish_social).toBe(true);
    expect(operacao.comment_to_dm).toBe(true);
    expect(operacao.chat_instagram).toBe(true);
    expect(operacao.chat_messenger).toBe(true);
  });

  it("equipe e templates da LP batem com Recepção+", () => {
    const comecar = capabilitiesForPlan("comecar");
    const recepcao = capabilitiesForPlan("recepcao");

    expect(comecar.departments).toBe(false);
    expect(comecar.rotation).toBe(false);
    expect(comecar.meta_templates).toBe(false);

    expect(included("recepcao", "Departamentos")).toBe(true);
    expect(included("recepcao", "Rodízio")).toBe(true);
    expect(included("recepcao", "Templates")).toBe(true);
    expect(included("recepcao", "Envio em massa")).toBe(true);
    expect(included("clinica", "Envio em massa")).toBe(true);
    expect(included("comecar", "Envio em massa")).toBe(true);
    expect(recepcao.departments).toBe(true);
    expect(recepcao.rotation).toBe(true);
    expect(recepcao.meta_templates).toBe(true);
  });

  it("gate da UI aponta para o plano mínimo da LP", () => {
    const recepcaoNeeds: UpgradeNeed[] = [
      "chat_instagram",
      "chat_messenger",
      "departments",
      "rotation",
      "meta_templates",
    ];
    for (const need of recepcaoNeeds) {
      expect(planThatUnlocks(need)).toBe("recepcao");
      expect(suggestedPlanForNeed(need, "comecar")).toBe("recepcao");
    }

    expect(planThatUnlocks("publish_social")).toBe("operacao");
    expect(planThatUnlocks("comment_to_dm")).toBe("operacao");
    expect(suggestedPlanForNeed("publish_social", "comecar")).toBe("operacao");
    expect(suggestedPlanForNeed("publish_social", "recepcao")).toBe("operacao");
    expect(suggestedPlanForNeed("comment_to_dm", "recepcao")).toBe("operacao");

    expect(suggestedPlanForNeed("seats", "comecar")).toBe("recepcao");
    expect(suggestedPlanForNeed("conversations", "comecar")).toBe("recepcao");
    expect(suggestedPlanForNeed("seats", "recepcao")).toBe("operacao");
    expect(suggestedPlanForNeed("conversations", "recepcao")).toBe("operacao");
    expect(suggestedPlanForNeed(undefined, "operacao")).toBeNull();
  });

  it("Operação inclui tudo do Recepção e o Recepção inclui WhatsApp Oficial do Começar", () => {
    const recepcao = PLAN_DEFINITIONS.recepcao.capabilities;
    const operacao = PLAN_DEFINITIONS.operacao.capabilities;
    expect(operacao.departments).toBe(recepcao.departments);
    expect(operacao.rotation).toBe(recepcao.rotation);
    expect(operacao.meta_templates).toBe(recepcao.meta_templates);
    expect(operacao.chat_whatsapp_cloud).toBe(true);
    expect(included("clinica", "Tudo do Recepção")).toBe(true);
    expect(included("recepcao", "Tudo do Começar")).toBe(true);
  });

  it("selo de garantia nos cards bate com a FAQ", () => {
    expect(PLAN_GUARANTEE_SEAL.title).toBe("Garantia de 7 dias");
    expect(PLAN_GUARANTEE_SEAL.text).toMatch(/100% da primeira mensalidade/);
    expect(MARKETING_FAQ.find((item) => item.id === "garantia")?.a).toMatch(/7 dias/);
  });
});
