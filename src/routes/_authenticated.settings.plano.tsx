import { Outlet, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/settings/plano")({
  component: () => <Outlet />,
});
