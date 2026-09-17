import { createServerFn } from "@tanstack/react-start";

/** Número público de vendas (landing / botão flutuante). Sem auth. */
export const getPublicChatzenSalesWhatsApp = createServerFn({ method: "POST" }).handler(
  async () => {
    const { resolveChatzenSalesWhatsAppE164 } = await import("@/lib/chatzen-sales-whatsapp.server");
    const e164 = await resolveChatzenSalesWhatsAppE164();
    return { e164 };
  },
);
