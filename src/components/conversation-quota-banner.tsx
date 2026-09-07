import type { CSSProperties } from "react";
import { AlertTriangle } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useWorkspacePlan } from "@/hooks/use-workspace-plan";
import { useIsSuperAdmin } from "@/hooks/use-is-super-admin";
import { conversationInviteCopy, isNearConversationLimit } from "@/lib/conversation-quota-ui";

function formatRemain(iso: string | null): string {
  if (!iso) return "";
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "hoje";
  const hours = Math.ceil(ms / (60 * 60 * 1000));
  if (hours < 24) return hours === 1 ? "1 hora" : `${hours} horas`;
  const days = Math.ceil(hours / 24);
  return days === 1 ? "1 dia" : `${days} dias`;
}

const bannerBase: CSSProperties = {
  padding: "10px 16px",
  fontSize: 13,
  display: "flex",
  alignItems: "center",
  gap: 8,
};

function PlansLink() {
  return (
    <Link to="/settings/plano" search={{ need: "conversations" }} style={{ color: "inherit", fontWeight: 600 }}>
      Ver planos
    </Link>
  );
}

export function ConversationQuotaBanner() {
  const { isSuperAdmin } = useIsSuperAdmin();
  const { data } = useWorkspacePlan();
  const conv = data?.conversations;
  if (isSuperAdmin || !conv) return null;

  if (conv.aiBlocked) {
    return (
      <div
        role="status"
        style={{
          ...bannerBase,
          background: "color-mix(in oklab, #EF4444 16%, var(--bg-base))",
          borderBottom: "1px solid color-mix(in oklab, #EF4444 35%, transparent)",
          color: "#FECACA",
        }}
      >
        <AlertTriangle size={14} />
        Limite de {conv.limit.toLocaleString("pt-BR")} conversas do mês atingido. A secretária
        parou de responder — sua equipe continua atendendo. <PlansLink /> para religar a IA.
      </div>
    );
  }

  if (conv.exceededAt) {
    return (
      <div
        role="status"
        style={{
          ...bannerBase,
          background: "color-mix(in oklab, #F59E0B 14%, var(--bg-base))",
          borderBottom: "1px solid color-mix(in oklab, #F59E0B 32%, transparent)",
          color: "#FDE68A",
        }}
      >
        <AlertTriangle size={14} />
        Você atingiu o limite de {conv.limit.toLocaleString("pt-BR")} conversas deste mês. A
        secretária ainda responde por mais {formatRemain(conv.graceEndsAt)}. Depois disso só a
        equipe atende. <PlansLink />
      </div>
    );
  }

  if (!isNearConversationLimit(conv)) return null;

  return (
    <div
      role="status"
      style={{
        ...bannerBase,
        background: "color-mix(in oklab, #F59E0B 14%, var(--bg-base))",
        borderBottom: "1px solid color-mix(in oklab, #F59E0B 32%, transparent)",
        color: "#FDE68A",
      }}
    >
      <AlertTriangle size={14} />
      {conversationInviteCopy(conv.used, conv.limit)} <PlansLink />
    </div>
  );
}
