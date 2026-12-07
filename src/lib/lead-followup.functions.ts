import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export type FollowupStats = {
  active: number;
  won: number;
  exhausted: number;
  stopped: number;
};

/**
 * Painel de resultados do resgate de lead: quantas sequências estão ativas,
 * recuperadas (won), esgotadas ou paradas. Leitura pelo dono do workspace.
 * Tolerante: se a tabela ainda não existe (migration não aplicada), devolve
 * zeros em vez de quebrar a tela.
 */
export const getFollowupStats = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ stats: FollowupStats }> => {
    const empty: FollowupStats = { active: 0, won: 0, exhausted: 0, stopped: 0 };
    try {
      const { data: ownerId } = await context.supabase.rpc("get_my_workspace_owner");
      const owner = (ownerId as string | null) ?? context.userId;
      const statuses = ["active", "won", "exhausted", "stopped"] as const;
      const results = await Promise.all(
        statuses.map((s) =>
          supabaseAdmin
            .from("lead_followup_sequences")
            .select("id", { count: "exact", head: true })
            .eq("owner_user_id", owner)
            .eq("status", s),
        ),
      );
      const stats = { ...empty };
      statuses.forEach((s, i) => {
        stats[s] = results[i].count ?? 0;
      });
      return { stats };
    } catch {
      return { stats: empty };
    }
  });

/**
 * Follow-up assistido: o atendente descartou a sugestão da IA ("não precisa
 * retomar"). Encerra a sequência e tira o card da coluna Follow-up.
 */
export const dismissFollowupSuggestionFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ contactId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => {
    const { data: ownerId } = await context.supabase.rpc("get_my_workspace_owner");
    const owner = (ownerId as string | null) ?? context.userId;
    const { dismissFollowupSuggestion } = await import("@/lib/lead-followup.server");
    return dismissFollowupSuggestion({ ownerId: owner, contactId: data.contactId });
  });

async function workspaceOwner(context: {
  supabase: { rpc: (fn: string) => PromiseLike<{ data: unknown }> };
  userId: string;
}): Promise<string> {
  const { data } = await context.supabase.rpc("get_my_workspace_owner");
  return (data as string | null) ?? context.userId;
}

/**
 * Qualificação do lead pelo vendedor (botões na conversa). A IA nunca chama
 * isto: ela só grava sugestão. Desqualificar exige motivo.
 */
export const setLeadStatusFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        contactId: z.string().uuid(),
        status: z.enum(["new", "qualified", "disqualified"]),
        reason: z.string().max(300).optional().nullable(),
      })
      .refine((v) => v.status !== "disqualified" || !!v.reason?.trim(), {
        message: "Motivo obrigatório para desqualificar",
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => {
    const owner = await workspaceOwner(context);
    const { setLeadStatus } = await import("@/lib/lead-followup.server");
    return setLeadStatus({
      ownerId: owner,
      contactId: data.contactId,
      userId: context.userId,
      status: data.status,
      reason: data.reason ?? null,
    });
  });

/** Vendedor ignorou a sugestão da IA (opcionalmente: enviar a tentativa mesmo assim). */
export const dismissLeadSuggestionFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ contactId: z.string().uuid(), sendAttempt: z.boolean().optional() }).parse(input),
  )
  .handler(async ({ data, context }): Promise<{ ok: boolean; started?: boolean }> => {
    const owner = await workspaceOwner(context);
    const { dismissLeadSuggestion } = await import("@/lib/lead-followup.server");
    return dismissLeadSuggestion({
      ownerId: owner,
      contactId: data.contactId,
      sendAttempt: data.sendAttempt,
    });
  });

/** Desfaz o "cliente pediu para não ser contatado". */
export const reactivateFollowupFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ contactId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => {
    const owner = await workspaceOwner(context);
    const { reactivateFollowup } = await import("@/lib/lead-followup.server");
    return reactivateFollowup({ ownerId: owner, contactId: data.contactId });
  });
