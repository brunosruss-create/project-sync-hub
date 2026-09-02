import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { SocialSessionChrome } from "@/features/social-compose/social-session-chrome";

const SocialSearch = z
  .object({
    channel: z.enum(["instagram", "facebook", "youtube", "tiktok"]).optional(),
    postId: z.preprocess(
      (v) => (typeof v === "string" && v.length > 0 ? v : undefined),
      z.string().uuid().optional(),
    ),
  })
  .passthrough();

export const Route = createFileRoute("/_authenticated/social")({
  component: SocialSessionChrome,
  validateSearch: (search) => SocialSearch.parse(search),
});
