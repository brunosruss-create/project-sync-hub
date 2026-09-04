/**
 * Regras de atribuição / devolução à IA — puras, para o server fn e os testes
 * exercitarem o mesmo critério. O gate de resposta continua sendo
 * `!!assigned_agent_id` nos webhooks.
 */

export const RELEASE_TO_AI_PATCH = {
  assigned_agent_id: null,
  kanban_column: "waiting",
} as const;

export const RESOLVE_CONTACT_PATCH = {
  kanban_column: "resolved",
  assigned_agent_id: null,
} as const;

/** Sem pessoa e sem departamento = soltar o robô, não rodízio. */
export function isReleaseToAi(input: {
  agentUserId: string | null;
  departmentId?: string | null;
}): boolean {
  return input.agentUserId === null && !input.departmentId;
}

export function canAssignToPerson(isManager: boolean): boolean {
  return isManager;
}

export function canReleaseToAi(input: {
  isManager: boolean;
  userId: string;
  currentAssignedAgentId: string | null | undefined;
}): boolean {
  if (input.isManager) return true;
  return !!input.currentAssignedAgentId && input.currentAssignedAgentId === input.userId;
}

/**
 * Conversa que estava encerrada e recebeu mensagem de novo.
 * IA ligada: zera o atendente para o robô voltar. IA desligada: só atribui
 * se o rodízio escolheu alguém e ainda não havia responsável.
 */
export function patchOnReopenFromTerminal(opts: {
  aiEnabled: boolean;
  currentAssignedId: string | null;
  autoAssign: string | null;
}): { kanban_column: "waiting"; assigned_agent_id?: string | null } {
  const patch: { kanban_column: "waiting"; assigned_agent_id?: string | null } = {
    kanban_column: "waiting",
  };
  if (opts.aiEnabled) {
    patch.assigned_agent_id = null;
  } else if (!opts.currentAssignedId && opts.autoAssign) {
    patch.assigned_agent_id = opts.autoAssign;
  }
  return patch;
}
