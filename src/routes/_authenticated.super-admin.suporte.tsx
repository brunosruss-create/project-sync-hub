import { Outlet, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/super-admin/suporte")({
  component: () => <Outlet />,
});
