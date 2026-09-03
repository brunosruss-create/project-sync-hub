/**
 * Quem deve ver o guia inicial. Puro (sem I/O) para testar o contrato
 * sem subir servidor.
 *
 * - Só o dono do workspace (linha self em workspace_members).
 * - `onboarding_completed` é a fonte de verdade depois que o guia termina.
 * - Tenant que já tem contato no inbox é tratado como estabelecido: não
 *   trancamos quem já usava o produto antes deste guia existir.
 *   Serviço criado no meio do wizard NÃO libera a trava — senão o passo
 *   de serviços expulsaria a pessoa do restante.
 */
export function resolveOnboardingGate(input: {
  onboardingCompleted: boolean;
  isWorkspaceOwner: boolean;
  contactCount: number;
}): { completed: boolean; shouldOnboard: boolean } {
  const established = input.contactCount > 0;
  const completed = input.onboardingCompleted || established;
  return {
    completed,
    shouldOnboard: input.isWorkspaceOwner && !completed,
  };
}
