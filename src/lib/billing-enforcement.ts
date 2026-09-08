// Regra de conexão Zernio conforme o estado de cobrança do workspace.
// A Zernio cobra por dia conectado, então perder o direito precisa soltar a
// instância. Evolution/QR não custa e fica de fora (ver zernio-account-sync).

/** Dias de tolerância no atraso (past_due) antes de desconectar da Zernio. */
export const ZERNIO_GRACE_DAYS = 7;

export const ZERNIO_GRACE_MS = ZERNIO_GRACE_DAYS * 24 * 60 * 60 * 1000;

export type ZernioBillingAction =
  | "disconnect_now" // direito acabou: canceled/unpaid → solta já
  | "schedule_grace" // atraso: agenda desconexão para +7 dias
  | "cancel_grace"; // voltou a pagar / segue pago → cancela job pendente

/**
 * Mapeia o status da assinatura Stripe para a ação de conexão na Zernio.
 * - canceled / unpaid → desconecta na hora (Stripe já esgotou as tentativas).
 * - past_due → agenda para +7 dias (tolerância).
 * - active / trialing / comped / legado (null/"") → mantém, cancela grace.
 */
export function zernioActionForStatus(
  status: string | null | undefined,
): ZernioBillingAction {
  if (status === "past_due") return "schedule_grace";
  if (status === "canceled" || status === "unpaid" || status === "incomplete_expired") {
    return "disconnect_now";
  }
  return "cancel_grace";
}

/** True se, no momento em que o job de grace roda, ainda deve desconectar. */
export function shouldDisconnectOnGraceRun(
  status: string | null | undefined,
): boolean {
  return zernioActionForStatus(status) !== "cancel_grace";
}
