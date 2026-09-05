import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getWorkspacePlanState } from "@/lib/workspace-plan.functions";
import { DEFAULT_WORKSPACE_CAPABILITIES } from "@/lib/workspace-capabilities";
import { useAuth } from "@/hooks/use-auth";

export function useWorkspacePlan() {
  const { user } = useAuth();
  const fn = useServerFn(getWorkspacePlanState);
  const query = useQuery({
    queryKey: ["workspace-plan"],
    queryFn: () => fn(),
    enabled: !!user,
    staleTime: 30_000,
    refetchInterval: (q) => (q.state.data?.paid === false ? 3000 : false),
  });
  return {
    ...query,
    plan: query.data?.plan ?? "comecar",
    planLabel: query.data?.planLabel ?? "Começar",
    caps: query.data?.capabilities ?? DEFAULT_WORKSPACE_CAPABILITIES,
  };
}
