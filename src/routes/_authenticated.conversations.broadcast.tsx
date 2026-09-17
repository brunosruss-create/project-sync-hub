import { createFileRoute } from "@tanstack/react-router";
import { BroadcastPage } from "@/features/broadcast/broadcast-page";

export const Route = createFileRoute("/_authenticated/conversations/broadcast")({
  component: BroadcastPage,
  head: () => ({
    meta: [{ title: "Envio em massa | chatzen" }],
  }),
});
