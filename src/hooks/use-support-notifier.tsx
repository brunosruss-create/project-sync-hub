import * as React from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useLocale } from "@/i18n/locale-provider";

export type SupportNotification = {
  id: string;
  ticket_id: string | null;
  kind: string;
  title: string;
  body: string;
  created_at: string;
};

export function useSupportNotifier() {
  const { user } = useAuth();
  const { t } = useLocale();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const isAdmin = path.startsWith("/super-admin");
  const [unread, setUnread] = React.useState<SupportNotification[]>([]);

  const load = React.useCallback(async () => {
    if (!user) {
      setUnread([]);
      return;
    }
    const { data } = await supabase
      .from("support_notifications")
      .select("id,ticket_id,kind,title,body,created_at")
      .eq("user_id", user.id)
      .is("read_at", null)
      .order("created_at", { ascending: false })
      .limit(20);
    setUnread((data ?? []) as SupportNotification[]);
  }, [user]);

  React.useEffect(() => {
    void load();
  }, [load]);

  React.useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`support-notify:${user.id}`)
      .on(
        "postgres_changes" as "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "support_notifications",
          filter: `user_id=eq.${user.id}`,
        } as any,
        (payload: any) => {
          const row = payload.new as SupportNotification | undefined;
          if (!row?.id) return;
          setUnread((prev) => [row, ...prev.filter((p) => p.id !== row.id)].slice(0, 20));
          void qc.invalidateQueries({ queryKey: ["support-ticket"] });
          void qc.invalidateQueries({ queryKey: ["support-tickets"] });
          void qc.invalidateQueries({ queryKey: ["admin", "support-ticket"] });
          void qc.invalidateQueries({ queryKey: ["admin", "support-tickets"] });
          toast(row.title, {
            description: row.body || undefined,
            action: row.ticket_id
              ? {
                  label: t("common.open"),
                  onClick: () =>
                    isAdmin
                      ? navigate({
                          to: "/super-admin/suporte/$ticketId",
                          params: { ticketId: row.ticket_id as string },
                        })
                      : navigate({
                          to: "/settings/suporte/$ticketId",
                          params: { ticketId: row.ticket_id as string },
                        }),
                }
              : undefined,
          });
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user, navigate, qc, isAdmin, t]);

  const markRead = React.useCallback(async (id: string) => {
    setUnread((prev) => prev.filter((n) => n.id !== id));
    await supabase
      .from("support_notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("id", id);
  }, []);

  const markAllRead = React.useCallback(async () => {
    const ids = unread.map((n) => n.id);
    setUnread([]);
    if (!ids.length || !user) return;
    await supabase
      .from("support_notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("user_id", user.id)
      .is("read_at", null);
  }, [unread, user]);

  return { unread, markRead, markAllRead, reload: load };
}
