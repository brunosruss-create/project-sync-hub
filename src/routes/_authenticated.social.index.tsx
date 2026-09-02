import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/social/")({
  beforeLoad: ({ search }) => {
    throw redirect({ to: "/social/posts", search: search as any });
  },
  component: () => null,
});
