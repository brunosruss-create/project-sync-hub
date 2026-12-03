import { createFileRoute } from "@tanstack/react-router";
import { SeatLabPage } from "@/features/seat-lab/seat-lab-page";

export const Route = createFileRoute("/_authenticated/seat-lab")({
  component: SeatLabPage,
});
