import * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/empty-state";
import { PLAN_UPSELL_COPY, parseWorkspaceCapabilities } from "@/lib/workspace-capabilities";
import { useProfile } from "@/hooks/use-profile";
import {
  listCommentAutomations,
  toggleCommentAutomation,
} from "@/lib/comment-automations.functions";
import { NewCommentAutomationWizard } from "@/features/social-compose/new-comment-automation-wizard";

export const Route = createFileRoute("/_authenticated/social/automations")({
  component: SocialAutomationsPage,
});

const STATUS_VARIANT: Record<string, "success" | "warning" | "danger" | "neutral" | "info"> = {
  active: "success",
  pending: "info",
  paused: "neutral",
  failed: "danger",
};

const STATUS_LABEL: Record<string, string> = {
  pending: "Aguardando publicação",
  active: "Ligada",
  paused: "Pausada",
  failed: "Falhou",
};

function SocialAutomationsPage() {
  const { data: profile } = useProfile();
  const caps = parseWorkspaceCapabilities(profile?.capabilities);
  const listFn = useServerFn(listCommentAutomations);
  const toggleFn = useServerFn(toggleCommentAutomation);
  const qc = useQueryClient();
  const [wizard, setWizard] = React.useState(false);

  const q = useQuery({
    queryKey: ["comment-automations"],
    queryFn: () => listFn(),
    enabled: caps.comment_to_dm,
  });

  const toggle = useMutation({
    mutationFn: (p: { id: string; active: boolean }) => toggleFn({ data: p }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["comment-automations"] }),
    onError: (e: any) => toast.error(e?.message ?? "Falha."),
  });

  if (!caps.comment_to_dm) {
    return (
      <div className="flex flex-col" style={{ gap: 12, maxWidth: 520 }}>
        <h1 style={{ fontSize: 22, fontWeight: 600 }}>Automações</h1>
        <p style={{ fontSize: 14, color: "var(--text-muted)" }}>{PLAN_UPSELL_COPY}</p>
      </div>
    );
  }

  const rows = q.data?.automations ?? [];

  return (
    <div className="flex flex-col" style={{ gap: 16 }}>
      <div className="flex flex-wrap items-start justify-between" style={{ gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 600, letterSpacing: "-0.015em" }}>Automações</h1>
          <p style={{ marginTop: 2, fontSize: 12, color: "var(--text-muted)", maxWidth: 560 }}>
            Não publica posts. Só responde comentário no Instagram com uma DM. O conteúdo em si fica em
            Publicações.
          </p>
        </div>
        <button type="button" onClick={() => setWizard((v) => !v)} style={primary}>
          {wizard ? "Fechar" : "Nova automação"}
        </button>
      </div>

      {wizard && (
        <Card style={{ padding: 16 }}>
          <NewCommentAutomationWizard onDone={() => setWizard(false)} />
        </Card>
      )}

      {rows.length === 0 && !wizard ? (
        <EmptyState
          title="Nenhuma automação ainda"
          description="Escolha um post já publicado (nesta app ou no Instagram) e defina a palavra que dispara a DM."
          action={{
            label: "Nova automação",
            onClick: () => setWizard(true),
          }}
        />
      ) : (
        <div className="flex flex-col" style={{ gap: 10 }}>
          {rows.map((r: any) => (
            <Card key={r.id} style={{ padding: 16 }}>
              <div className="flex items-start justify-between" style={{ gap: 12 }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>“{r.keyword}”</div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
                    {r.post_preview || "(sem texto)"}
                  </div>
                  <div style={{ fontSize: 12, marginTop: 8 }}>{r.dm_message}</div>
                  {r.error_message && (
                    <div style={{ fontSize: 12, color: "#B45309", marginTop: 6 }}>{r.error_message}</div>
                  )}
                </div>
                <div className="flex flex-col items-end" style={{ gap: 8 }}>
                  <Badge variant={STATUS_VARIANT[r.status] ?? "neutral"}>
                    {STATUS_LABEL[r.status] ?? r.status}
                  </Badge>
                  {r.status === "active" && (
                    <button type="button" onClick={() => toggle.mutate({ id: r.id, active: false })} style={ghost}>
                      Pausar
                    </button>
                  )}
                  {(r.status === "paused" || r.status === "failed") && (
                    <button type="button" onClick={() => toggle.mutate({ id: r.id, active: true })} style={ghost}>
                      Religar
                    </button>
                  )}
                  <Link to="/social/posts" style={{ fontSize: 12, color: "var(--brand-400)" }}>
                    Meus Posts
                  </Link>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

const ghost: React.CSSProperties = {
  height: 28,
  padding: "0 10px",
  borderRadius: "var(--radius-pill)",
  border: "1px solid var(--border)",
  background: "transparent",
  fontSize: 12,
  cursor: "pointer",
  color: "var(--text-primary)",
};

const primary: React.CSSProperties = {
  height: 32,
  padding: "0 14px",
  borderRadius: "var(--radius-pill)",
  border: "none",
  background: "var(--brand-400)",
  color: "#fff",
  fontSize: 13,
  fontWeight: 500,
  cursor: "pointer",
};
