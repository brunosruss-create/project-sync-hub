import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getOnboardingStatus } from "@/lib/onboarding.functions";
import { OnboardingWizard } from "@/features/onboarding/onboarding-wizard";
import { ManagerOnly } from "@/components/manager-only";

export const Route = createFileRoute("/_authenticated/onboarding")({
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
