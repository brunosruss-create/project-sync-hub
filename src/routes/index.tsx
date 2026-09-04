import { createFileRoute } from "@tanstack/react-router";
import { LandingPage } from "@/features/marketing/landing-page";
import { getPlatformBrand } from "@/lib/platform-brand.functions";

export const Route = createFileRoute("/")({
  loader: () => getPlatformBrand(),
  component: Home,
});

function Home() {
  const brand = Route.useLoaderData();
  return <LandingPage brand={brand} />;
}
