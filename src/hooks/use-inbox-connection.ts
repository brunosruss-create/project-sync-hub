import * as React from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  describeInboxConnection,
  type InboxConnectionDetail,
} from "@/lib/inbox-connection";

export function useInboxConnection(workspaceOwnerId: string | null): InboxConnectionDetail & {
  status: "loading" | "connected" | "disconnected";
} {
  const [detail, setDetail] = React.useState<InboxConnectionDetail>({
    ready: false,
    kind: "none",
    label: null,
  });
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    if (!workspaceOwnerId) return;
    let cancelled = false;
    (async () => {
      const [evo, zernio] = await Promise.all([
        supabase
          .from("whatsapp_instances")
          .select("status,phone_number")
          .eq("owner_user_id", workspaceOwnerId)
          .order("updated_at", { ascending: false })
          .limit(1),
        supabase
          .from("zernio_accounts")
          .select("platform,status,username")
          .eq("owner_user_id", workspaceOwnerId),
      ]);
      if (cancelled) return;
      setDetail(
        describeInboxConnection({
          evolutionStatus: evo.data?.[0]?.status as string | undefined,
          evolutionPhone: evo.data?.[0]?.phone_number as string | undefined,
          zernioAccounts: (zernio.data ?? []) as {
            platform?: string;
            status?: string;
            username?: string;
          }[],
        }),
      );
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [workspaceOwnerId]);

  return {
    ...detail,
    status: loading ? "loading" : detail.ready ? "connected" : "disconnected",
  };
}
