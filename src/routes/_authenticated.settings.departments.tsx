import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/settings/departments")({
  beforeLoad: () => {
    throw redirect({ to: "/settings/team", hash: "departamentos" });
  },
});
