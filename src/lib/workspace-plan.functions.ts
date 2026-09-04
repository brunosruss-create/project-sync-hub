import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { resolveWorkspaceOwnerId } from "@/lib/workspace.server";
import {
  countActiveSeats,
  loadWorkspaceCapabilities,
  loadWorkspacePlan,
  syncConversationQuota,
} from "@/lib/workspace-capabilities.server";
import {
  limitsForPlan,
  PRODUCT_PLAN_LABELS,
  type ProductPlanId,
} from "@/lib/workspace-plan";
import type { WorkspaceCapabilities } from "@/lib/workspace-capabilities";
import type { ConversationQuotaState } from "@/lib/workspace-plan";

export type WorkspacePlanState = {
  ownerId: string;
  plan: ProductPlanId;
  planLabel: string;
  capabilities: WorkspaceCapabilities;
  maxSeats: number;
  seatsUsed: number;
  conversations: ConversationQuotaState;
};

export const getWorkspacePlanState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<WorkspacePlanState> => {
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    const plan = await loadWorkspacePlan(ownerId);
    const [capabilities, seatsUsed, conversations] = await Promise.all([
      loadWorkspaceCapabilities(ownerId),
      countActiveSeats(ownerId),
      syncConversationQuota(ownerId),
    ]);
    const limits = limitsForPlan(plan);
    return {
      ownerId,
      plan,
      planLabel: PRODUCT_PLAN_LABELS[plan],
      capabilities,
      maxSeats: limits.maxSeats,
      seatsUsed,
      conversations,
    };
  });
