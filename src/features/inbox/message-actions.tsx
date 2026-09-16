import * as React from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { ChevronDown, Reply, Forward, Copy, Pencil, Trash2, Download } from "lucide-react";
import { toast } from "sonner";
import { isZernioMessagingChannel } from "@/lib/contact-channel";
import { useLocale } from "@/i18n/locale-provider";

export type MessageActionContext = {
  id: string;
  isMe: boolean;
  content: string;
  mediaUrl?: string | null;
  mediaName?: string | null;
  messageType: string;
  /** Nota interna: menu reduzido, sem nada que possa mandar o texto ao cliente. */
  isInternal?: boolean;
};

type Props = {
  message: MessageActionContext;
  bubbleBg: string;
  /** Canal do contato. Define quais ações a API suporta (ver derivação abaixo). */
  channel?: "whatsapp_evolution" | "whatsapp_cloud" | "instagram" | "facebook" | null;
  onReply?: (m: MessageActionContext) => void;
  onForward?: (m: MessageActionContext) => void;
  onReact?: (m: MessageActionContext, emoji: string) => void;
  onEdit?: (m: MessageActionContext) => void;
  onDelete?: (m: MessageActionContext) => void;
};

const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

export function MessageActions({
  message,
  bubbleBg,
  channel,
  onReply,
  onForward,
  onReact,
  onEdit,
  onDelete,
}: Props) {
  const { t } = useLocale();
  const { isMe } = message;

  // Capacidades por canal (a API rejeita o resto — ver evolution.functions.ts):
  // - Instagram não tem reação (Meta não expõe via API de DM).
  // - Editar e apagar-para-todos só existem no WhatsApp Evolution; nos canais
  //   Zernio (whatsapp_cloud/instagram) a Zernio devolve 400.
  const isZernio = isZernioMessagingChannel(channel);
  const canReact = channel !== "instagram" && channel !== "facebook";
  const canEdit = !isZernio;
  const canDeleteForEveryone = !isZernio;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content ?? "");
      toast.success(t("inbox.copied"));
    } catch {
      toast.error(t("inbox.copyFail"));
    }
  };

  const handleDownload = () => {
    if (!message.mediaUrl) {
      toast.error(t("inbox.nothingToDownload"));
      return;
    }
    const a = document.createElement("a");
    a.href = message.mediaUrl;
    a.download = message.mediaName ?? "";
    a.target = "_blank";
    a.rel = "noreferrer";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const hasMedia = !!message.mediaUrl;
  const hasText = !!message.content;

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label={t("inbox.messageOptions")}
          onClick={(e) => e.stopPropagation()}
          className="opacity-0 group-hover/msg:opacity-100 focus:opacity-100 data-[state=open]:opacity-100"
          style={{
            position: "absolute",
            top: 0,
            right: isMe ? 0 : "auto",
            left: isMe ? "auto" : 0,
            width: 36,
            height: 26,
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
            padding: "0 6px",
            border: "none",
            cursor: "pointer",
            borderTopRightRadius: isMe ? 12 : 0,
            borderTopLeftRadius: isMe ? 0 : 12,
            background: `linear-gradient(225deg, ${bubbleBg} 45%, color-mix(in oklab, ${bubbleBg} 0%, transparent) 100%)`,
            transition: "opacity 120ms ease-out",
            zIndex: 2,
          }}
        >
          <ChevronDown size={18} color="var(--text-muted)" strokeWidth={2.25} />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align={isMe ? "end" : "start"}
          sideOffset={4}
          style={{
            minWidth: 200,
            background: "var(--bg-surface)",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius-card)",
            padding: 4,
            boxShadow: "0 8px 24px rgba(0,0,0,0.25)",
            zIndex: 50,
            fontSize: 13,
            color: "var(--text-primary)",
          }}
        >
          {/* Reações são do WhatsApp — nota interna nunca esteve lá, e o
              Instagram não suporta reação via API. */}
          {!message.isInternal && canReact && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 2,
              padding: "4px 4px 6px",
              borderBottom: "1px solid var(--border)",
              marginBottom: 4,
            }}
          >
            {QUICK_REACTIONS.map((emoji) => (
              <DropdownMenu.Item
                key={emoji}
                onSelect={() => onReact?.(message, emoji)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 28,
                  height: 28,
                  borderRadius: "var(--radius-pill)",
                  cursor: "pointer",
                  outline: "none",
                  fontSize: 18,
                  lineHeight: 1,
                }}
                onMouseEnter={(e) => {
                  (e.currentTarget as HTMLElement).style.background = "var(--bg-overlay)";
                  (e.currentTarget as HTMLElement).style.transform = "scale(1.2)";
                }}
                onMouseLeave={(e) => {
                  (e.currentTarget as HTMLElement).style.background = "transparent";
                  (e.currentTarget as HTMLElement).style.transform = "scale(1)";
                }}
              >
                {emoji}
              </DropdownMenu.Item>
            ))}
          </div>
          )}
          {/* Responder e Encaminhar mandam texto ao WhatsApp — fora para nota. */}
          {!message.isInternal && (
            <>
              <Item icon={<Reply size={15} />} label={t("inbox.reply")} onSelect={() => onReply?.(message)} />
              <Item icon={<Forward size={15} />} label={t("inbox.forward")} onSelect={() => onForward?.(message)} />
            </>
          )}
          {hasText && <Item icon={<Copy size={15} />} label={t("inbox.copy")} onSelect={handleCopy} />}
          {hasMedia && !message.isInternal && (
            <Item icon={<Download size={15} />} label={t("inbox.download")} onSelect={handleDownload} />
          )}
          {isMe && hasText && !message.isInternal && canEdit && (
            <Item icon={<Pencil size={15} />} label={t("common.edit")} onSelect={() => onEdit?.(message)} />
          )}
          {((isMe && canDeleteForEveryone) || message.isInternal) && (
            <>
              <DropdownMenu.Separator style={{ height: 1, background: "var(--border)", margin: "4px 0" }} />
              <Item
                icon={<Trash2 size={15} />}
                label={message.isInternal ? t("inbox.deleteNote") : t("inbox.deleteForEveryone")}
                danger
                onSelect={() => onDelete?.(message)}
              />
            </>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function Item({
  icon,
  label,
  onSelect,
  danger,
}: {
  icon: React.ReactNode;
  label: string;
  onSelect: () => void;
  danger?: boolean;
}) {
  return (
    <DropdownMenu.Item
      onSelect={onSelect}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "8px 10px",
        borderRadius: "var(--radius-control)",
        cursor: "pointer",
        outline: "none",
        color: danger ? "var(--danger, #ef4444)" : "var(--text-primary)",
      }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLElement).style.background = "var(--bg-overlay)";
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLElement).style.background = "transparent";
      }}
    >
      <span style={{ display: "inline-flex", color: danger ? "var(--danger, #ef4444)" : "var(--text-muted)" }}>
        {icon}
      </span>
      <span>{label}</span>
    </DropdownMenu.Item>
  );
}
