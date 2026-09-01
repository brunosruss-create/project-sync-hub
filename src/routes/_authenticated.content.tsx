import { createFileRoute, redirect } from "@tanstack/react-router";

/** Postagem-IA saiu da cara do produto. Bookmarks /content/* voltam para Publicações. */
export const Route = createFileRoute("/_authenticated/content")({
  beforeLoad: () => {
    throw redirect({ to: "/social/accounts" });
  },
  component: () => null,
});
