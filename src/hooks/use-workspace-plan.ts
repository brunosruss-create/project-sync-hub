import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getWorkspacePlanState } from "@/lib/workspace-plan.functions";
import {
  DEFAULT_WORKSPACE_CAPABILITIES,
  FULL_WORKSPACE_CAPABILITIES,
} from "@/lib/workspace-capabilities";
import { useAuth } from "@/hooks/use-auth";
import { useIsSuperAdmin } from "@/hooks/use-is-super-admin";

export function useWorkspacePlan() {
  const { user } = useAuth();
  const { isSuperAdmin } = useIsSuperAdmin();
  const fn = useServerFn(getWorkspacePlanState);
  const query = useQuery({
    queryKey: ["workspace-plan"],
    queryFn: () => fn(),
    enabled: !!user,
    staleTime: 30_000,
    refetchInterval: (q) =>
      q.state.data?.paid === false && !isSuperAdmin ? 3000 : false,
  });
  return {
    ...query,
    plan: query.data?.plan ?? "comecar",
    planLabel: query.data?.planLabel ?? "Começar",
    caps: isSuperAdmin
      ? FULL_WORKSPACE_CAPABILITIES
      : (query.data?.capabilities ?? DEFAULT_WORKSPACE_CAPABILITIES),
  };
}
