import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getPlatformBrand, type PlatformBrand } from "@/lib/platform-brand.functions";

const EMPTY: PlatformBrand = {
  logoUrl: null,
  logoDarkUrl: null,
  markUrl: null,
  markDarkUrl: null,
  fontUrl: null,
};

export function usePlatformBrand() {
  const getFn = useServerFn(getPlatformBrand);
  const q = useQuery({
    queryKey: ["platform-brand"],
    queryFn: () => getFn(),
    staleTime: 60_000,
    enabled: typeof window !== "undefined",
  });
  return { brand: q.data ?? EMPTY, isLoading: q.isLoading };
}
