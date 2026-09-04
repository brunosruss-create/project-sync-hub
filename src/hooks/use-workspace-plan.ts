import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getWorkspacePlanState } from "@/lib/workspace-plan.functions";
import { DEFAULT_WORKSPACE_CAPABILITIES } from "@/lib/workspace-capabilities";

export function useWorkspacePlan() {
  const fn = useServerFn(getWorkspacePlanState);
  const query = useQuery({
    queryKey: ["workspace-plan"],
    queryFn: () => fn(),
    staleTime: 30_000,
  });
  return {
    ...query,
    plan: query.data?.plan ?? "comecar",
    planLabel: query.data?.planLabel ?? "Começar",
    caps: query.data?.capabilities ?? DEFAULT_WORKSPACE_CAPABILITIES,
  };
}
