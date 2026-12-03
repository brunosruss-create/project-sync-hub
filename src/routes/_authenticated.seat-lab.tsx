import { createFileRoute } from "@tanstack/react-router";
import { SeatLabPage } from "@/features/seat-lab/seat-lab-shell";

export const Route = createFileRoute("/_authenticated/seat-lab")({
  component: SeatLabPage,
});
