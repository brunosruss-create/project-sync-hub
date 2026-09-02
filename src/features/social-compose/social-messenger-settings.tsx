import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import {
  getFacebookMessengerMenu,
  getInstagramIceBreakers,
  saveFacebookMessengerMenu,
  saveInstagramIceBreakers,
} from "@/lib/social-messenger.functions";

export function SocialMessengerSettings({
  accounts,
}: {
  accounts: Array<{ platform: string; account_id?: string | null; account_name?: string | null; status: string }>;
}) {
  const ig = accounts.find((a) => a.platform === "instagram" && a.status === "connected" && a.account_id);
  const fb = accounts.find((a) => a.platform === "facebook" && a.status === "connected" && a.account_id);
  if (!ig && !fb) return null;

  return (
    <div className="flex flex-col" style={{ gap: 12, marginTop: 16 }}>
      {ig?.account_id && <IceBreakersCard accountId={ig.account_id} name={ig.account_name} />}
      {fb?.account_id && <MenuCard accountId={fb.account_id} name={fb.account_name} />}
    </div>
  );
}

function IceBreakersCard({ accountId, name }: { accountId: string; name?: string | null }) {
  const qc = useQueryClient();
  const getFn = useServerFn(getInstagramIceBreakers);
  const saveFn = useServerFn(saveInstagramIceBreakers);
  const [text, setText] = React.useState("Horários\nValores\nAgendar");
  const q = useQuery({
    queryKey: ["ig-ice", accountId],
    queryFn: () => getFn({ data: { accountId } }),
  });
  React.useEffect(() => {
    const rows = q.data?.ice_breakers;
    if (Array.isArray(rows) && rows.length) {
      setText(rows.map((r: any) => r.question ?? r).join("\n"));
    }
  }, [q.data]);
  const save = useMutation({
    mutationFn: () =>
      saveFn({
        data: {
          accountId,
          questions: text.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 4),
        },
      }),
    onSuccess: () => {
      toast.success("Ice breakers salvos.");
      qc.invalidateQueries({ queryKey: ["ig-ice", accountId] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha"),
  });
  return (
    <Card style={{ padding: 16 }}>
      <h2 style={{ fontSize: 15, fontWeight: 600 }}>Ice breakers Instagram {name ? `· ${name}` : ""}</h2>
      <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>Até 4 perguntas no Direct.</p>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} style={{ width: "100%", marginTop: 8 }} />
      <button type="button" className="btn-primary" style={{ marginTop: 8 }} disabled={save.isPending} onClick={() => save.mutate()}>
        Salvar
      </button>
    </Card>
  );
}

function MenuCard({ accountId, name }: { accountId: string; name?: string | null }) {
  const getFn = useServerFn(getFacebookMessengerMenu);
  const saveFn = useServerFn(saveFacebookMessengerMenu);
  const [title, setTitle] = React.useState("Falar com atendente");
  useQuery({
    queryKey: ["fb-menu", accountId],
    queryFn: () => getFn({ data: { accountId } }),
  });
  const save = useMutation({
    mutationFn: () => saveFn({ data: { accountId, title, payload: "HUMAN_AGENT" } }),
    onSuccess: () => toast.success("Menu do Messenger salvo."),
    onError: (e: any) => toast.error(e?.message ?? "Falha"),
  });
  return (
    <Card style={{ padding: 16 }}>
      <h2 style={{ fontSize: 15, fontWeight: 600 }}>Menu persistente Messenger {name ? `· ${name}` : ""}</h2>
      <input value={title} onChange={(e) => setTitle(e.target.value)} style={{ width: "100%", marginTop: 8 }} />
      <button type="button" className="btn-primary" style={{ marginTop: 8 }} disabled={save.isPending} onClick={() => save.mutate()}>
        Salvar
      </button>
    </Card>
  );
}
