import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  parseWorkspaceCapabilities,
  type WorkspaceCapabilities,
  type WorkspaceCapabilityKey,
} from "@/lib/workspace-capabilities";

export async function loadWorkspaceCapabilities(ownerUserId: string): Promise<WorkspaceCapabilities> {
  const { data } = await supabaseAdmin
    .from("profiles")
    .select("capabilities")
    .eq("id", ownerUserId)
    .maybeSingle();
  return parseWorkspaceCapabilities((data as any)?.capabilities);
}

export async function assertWorkspaceCapability(
  ownerUserId: string,
  key: WorkspaceCapabilityKey,
  message = "Esta função não está disponível no plano atual.",
): Promise<void> {
  const caps = await loadWorkspaceCapabilities(ownerUserId);
  if (!caps[key]) throw new Error(message);
}
