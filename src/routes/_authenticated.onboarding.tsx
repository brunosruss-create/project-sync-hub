import { createFileRoute } from "@tanstack/react-router";
import { zodValidator } from "@tanstack/zod-adapter";
import { z } from "zod";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getOnboardingStatus } from "@/lib/onboarding.functions";
import { OnboardingWizard } from "@/features/onboarding/onboarding-wizard";
import { ManagerOnly } from "@/components/manager-only";

const searchSchema = z.object({
  ok: z
    .union([z.literal(true), z.literal("1"), z.literal("true")])
    .optional()
    .transform((value) => (value ? (true as const) : undefined))
    .catch(undefined),
  sid: z.string().max(200).optional().catch(undefined),
});

export const Route = createFileRoute("/_authenticated/onboarding")({
  validateSearch: zodValidator(searchSchema),
  component: () => (
    <ManagerOnly>
      <OnboardingPage />
    </ManagerOnly>
  ),
});

function OnboardingPage() {
  const getStatusFn = useServerFn(getOnboardingStatus);
  const statusQ = useQuery({
    queryKey: ["onboarding-status"],
    queryFn: () => getStatusFn(),
  });
  const reviewMode = statusQ.data?.completed === true && !statusQ.data?.should_onboard;
  return <OnboardingWizard reviewMode={!!reviewMode} />;
}
