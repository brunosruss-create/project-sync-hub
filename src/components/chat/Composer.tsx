import * as React from "react";
import {
  Smile,
  Paperclip,
  Mic,
  Send,
  Trash2,
  X,
  Image as ImageIcon,
  FileText,
  Camera,
  Play,
  Pause,
  StickyNote,
  Zap,
  LayoutTemplate,
  Clock,
  PackageSearch,
  MousePointerClick,
} from "lucide-react";
import Picker from "@emoji-mart/react";
import emojiData from "@emoji-mart/data";
import { toast } from "sonner";
import { renderTemplate } from "@/lib/message-templates";
import { useLocale } from "@/i18n/locale-provider";

const MAX_CHARS = 4096;
const MAX_RECORD_MS = 5 * 60 * 1000;

type AttachmentItem = { file: File; previewUrl?: string };

export type ComposerMode = "reply" | "note";

type Props = {
  draft: string;
  setDraft: (s: string) => void;
  taRef: React.RefObject<HTMLTextAreaElement | null>;
  onSend: () => void;
  onClosePanel?: () => void;
  onSendAttachments?: (files: File[], caption: string) => Promise<void>;
  onSendAudio?: (blob: Blob) => Promise<void>;
  replyingTo?: { author: string; content: string; isMe: boolean } | null;
  onCancelReply?: () => void;
  /**
   * Responder ao cliente ou anotar internamente. O estado mora no PAI de
   * propósito: `onSend` é a função do pai, e se o modo vivesse aqui dentro o
   * pai não saberia em qual está — esse split-brain ("o composer acha que é
   * nota, o pai acha que é resposta") é exatamente o bug de mandar anotação
   * privada para o WhatsApp do cliente.
   */
  mode?: ComposerMode;
  onModeChange?: (m: ComposerMode) => void;
  /** Respostas rápidas ativas do workspace. Vazio/ausente esconde o botão. */
  quickReplies?: QuickReplyOption[];
  /**
   * Valores para {{cliente}} / {{negocio}} etc. O Composer não conhece o
   * contato — quem sabe é o pai, então as variáveis vêm de lá já resolvidas.
   */
  templateVars?: Record<string, string>;
  /** Só WhatsApp oficial (Zernio) tem templates. Ausente/false esconde o botão. */
  templatesEnabled?: boolean;
  onOpenTemplates?: () => void;
  onOpenWaInteractive?: () => void;
  /**
   * Membros do workspace para autocomplete de `@` em nota interna. Vazio
   * esconde o autocomplete. O composer só chama `onMentionsChange` com o
   * subconjunto que o usuário efetivamente selecionou.
   */
  mentionCandidates?: MentionCandidate[];
  /**
   * Chamado sempre que a lista de mencionados muda. O pai acumula os IDs e
   * passa para `addInternalNote`. Zerar quando o pai envia (setDraft = "").
   */
  onMentionsChange?: (userIds: string[]) => void;
  /**
   * Callback de presence: `true` no primeiro keystroke, `false` quando o
   * usuário para de digitar (o pai gerencia o debounce). Só chamado no
   * modo de resposta (nota interna não vaza pro outro lado).
   */
  onTyping?: (typing: boolean) => void;
  /**
   * Chamado quando o usuário quer agendar o envio em vez de mandar agora.
   * O pai abre o modal de data/hora — o Composer só sinaliza a intenção.
   * Ausente esconde o botão.
   */
  onSchedule?: () => void;
  /**
   * Abre o catálogo de serviços. Ao selecionar um item, o pai insere o texto
   * formatado neste rascunho (chama `setDraft(atual + bloco)`). Ausente
   * esconde o botão.
   */
  onOpenCatalog?: () => void;
};

export type MentionCandidate = {
  user_id: string;
  full_name: string | null;
  email: string;
};

export type QuickReplyOption = {
  id: string;
  title: string;
  shortcut: string;
  body: string;
};

export function Composer({ draft, setDraft, taRef, onSend, onClosePanel, onSendAttachments, onSendAudio, replyingTo, onCancelReply, mode = "reply", onModeChange, quickReplies = [], templateVars, templatesEnabled = false, onOpenTemplates, onOpenWaInteractive, mentionCandidates = [], onMentionsChange, onTyping, onSchedule, onOpenCatalog }: Props) {
  const { t, locale } = useLocale();
  const isNote = mode === "note";
  const hasQuickReplies = quickReplies.length > 0;
  const hasText = draft.trim().length > 0;
  const nearLimit = draft.length > MAX_CHARS - 200;

  const [showEmoji, setShowEmoji] = React.useState(false);
  const [showAttachMenu, setShowAttachMenu] = React.useState(false);
  const [showQuick, setShowQuick] = React.useState(false);
  /**
   * Quando o picker foi aberto digitando "/algo", guarda onde o token começa e
   * o que já foi digitado. Serve para filtrar a lista e para apagar o token na
   * hora de inserir. `null` = picker aberto pelo botão.
   */
  const [slashToken, setSlashToken] = React.useState<{ start: number; term: string } | null>(null);

  /**
   * Menções: análogo ao slashToken, mas para `@` em nota interna.
   * `pickedUsers` é o conjunto de userIds que o usuário já confirmou.
   * Não deduzimos por regex no envio porque nomes podem colidir ("João" x
   * "João da Silva") — só marca quem foi explicitamente escolhido.
   */
  const [mentionToken, setMentionToken] = React.useState<
    { start: number; term: string } | null
  >(null);
  const [showMentions, setShowMentions] = React.useState(false);
  const [pickedUsers, setPickedUsers] = React.useState<string[]>([]);
  const mentionWrapRef = React.useRef<HTMLDivElement | null>(null);

  // Zera quando draft esvazia (envio concluído) ou quando sai do modo nota.
  React.useEffect(() => {
    if (!draft || mode !== "note") {
      if (pickedUsers.length > 0) {
        setPickedUsers([]);
        onMentionsChange?.([]);
      }
      setShowMentions(false);
      setMentionToken(null);
    }
    // Intencionalmente sem `pickedUsers` nas deps: zerar disparado por draft ""
    // não deve reagir a mudanças do próprio picked (loop infinito).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, mode]);
  const [attachments, setAttachments] = React.useState<AttachmentItem[]>([]);
  const [caption, setCaption] = React.useState("");

  const [isRecording, setIsRecording] = React.useState(false);
  const [recordMs, setRecordMs] = React.useState(0);
  const [audioPreview, setAudioPreview] = React.useState<{ blob: Blob; url: string; ms: number } | null>(null);
  const [isCancelingRec, setIsCancelingRec] = React.useState(false);

  const composerWrapRef = React.useRef<HTMLDivElement | null>(null);
  const emojiWrapRef = React.useRef<HTMLDivElement | null>(null);
  const attachWrapRef = React.useRef<HTMLDivElement | null>(null);
  const quickWrapRef = React.useRef<HTMLDivElement | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const fileInputCfgRef = React.useRef<{ accept: string; multiple: boolean; capture?: string }>({
    accept: "*",
    multiple: false,
  });

  const recorderRef = React.useRef<MediaRecorder | null>(null);
  const chunksRef = React.useRef<Blob[]>([]);
  const recStartRef = React.useRef<number>(0);
  const recTimerRef = React.useRef<number | null>(null);
  const recAutoStopRef = React.useRef<number | null>(null);
  const longPressTimerRef = React.useRef<number | null>(null);
  const pointerStartXRef = React.useRef<number>(0);
  const cancelingRef = React.useRef(false);

  // --- close popovers on outside click / escape
  React.useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (showEmoji && emojiWrapRef.current && !emojiWrapRef.current.contains(e.target as Node)) {
        setShowEmoji(false);
      }
      if (showAttachMenu && attachWrapRef.current && !attachWrapRef.current.contains(e.target as Node)) {
        setShowAttachMenu(false);
      }
      if (showQuick && quickWrapRef.current && !quickWrapRef.current.contains(e.target as Node)) {
        setShowQuick(false);
        setSlashToken(null);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (showQuick) { setShowQuick(false); setSlashToken(null); return; }
      if (showEmoji) { setShowEmoji(false); return; }
      if (showAttachMenu) { setShowAttachMenu(false); return; }
      if (attachments.length > 0) { clearAttachments(); return; }
      if (audioPreview) { discardAudioPreview(); return; }
      if (isRecording) { cancelRecording(); return; }
      onClosePanel?.();
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [showEmoji, showAttachMenu, showQuick, attachments.length, audioPreview, isRecording, onClosePanel]);

  // --- auto-resize textarea
  const autoResize = React.useCallback(() => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 120) + "px";
  }, [taRef]);

  React.useEffect(() => { autoResize(); }, [draft, autoResize]);

  /**
   * Insere texto na posição do cursor e reposiciona o caret depois dele.
   * Generalizado do antigo `insertEmoji` — emoji e resposta rápida fazem
   * exatamente a mesma coisa, mudando só o que é inserido.
   *
   * `replaceFrom` existe para o atalho `/`: ao escolher a resposta, o token
   * digitado ("/bomdia") precisa sumir junto, senão sobra no texto enviado.
   */
  const insertText = (text: string, replaceFrom?: number) => {
    const el = taRef.current;
    if (!el) {
      setDraft((draft + text).slice(0, MAX_CHARS));
      return;
    }
    const caret = el.selectionStart ?? draft.length;
    const start = replaceFrom ?? caret;
    const end = el.selectionEnd ?? caret;
    const next = (draft.slice(0, start) + text + draft.slice(end)).slice(0, MAX_CHARS);
    setDraft(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = Math.min(start + text.length, MAX_CHARS);
      el.selectionStart = el.selectionEnd = pos;
    });
  };

  const insertEmoji = (emoji: { native: string }) => insertText(emoji.native);

  // --- respostas rápidas
  const pickQuickReply = (qr: QuickReplyOption) => {
    // Variáveis resolvidas aqui, não salvas resolvidas: o texto no banco segue
    // com {{cliente}} e vale para qualquer contato.
    const body = renderTemplate(qr.body, templateVars ?? {});
    insertText(body, slashToken?.start);
    setShowQuick(false);
    setSlashToken(null);
  };

  /**
   * O picker some no modo nota, mas `showQuick` sobreviveria à troca: abrir a
   * lista, ir para nota e voltar a reabriria sozinha, sem ninguém pedir.
   */
  React.useEffect(() => {
    if (isNote) {
      setShowQuick(false);
      setSlashToken(null);
    }
  }, [isNote]);

  /**
   * Detecta "/termo" sendo digitado para abrir o picker filtrado. Só dispara
   * quando a barra abre uma palavra (início do texto ou depois de espaço/quebra),
   * para não capturar barra dentro de URL ou de data.
   */
  const detectSlash = (value: string, caret: number) => {
    if (!hasQuickReplies || isNote) return;
    const upToCaret = value.slice(0, caret);
    const match = /(?:^|[\s\n])\/([a-z0-9_-]*)$/i.exec(upToCaret);
    if (!match) {
      if (slashToken) { setSlashToken(null); setShowQuick(false); }
      return;
    }
    setSlashToken({ start: caret - match[1].length - 1, term: match[1].toLowerCase() });
    setShowQuick(true);
  };

  const visibleQuickReplies = React.useMemo(() => {
    const term = slashToken?.term ?? "";
    if (!term) return quickReplies;
    return quickReplies.filter(
      (q) =>
        q.shortcut.toLowerCase().includes(term) ||
        q.title.toLowerCase().includes(term),
    );
  }, [quickReplies, slashToken?.term]);

  // --- menções (@) em nota interna
  /**
   * Detecta `@termo` sendo digitado no draft, só no modo nota. Regex simétrica
   * à do slash: `@` só abre menção quando começa uma palavra (evita capturar
   * `@` de email dentro do texto).
   */
  const detectMention = (value: string, caret: number) => {
    if (mode !== "note" || mentionCandidates.length === 0) {
      if (mentionToken) {
        setMentionToken(null);
        setShowMentions(false);
      }
      return;
    }
    const upToCaret = value.slice(0, caret);
    const match = /(?:^|[\s\n])@([^\s@]{0,32})$/.exec(upToCaret);
    if (!match) {
      if (mentionToken) {
        setMentionToken(null);
        setShowMentions(false);
      }
      return;
    }
    setMentionToken({
      start: caret - match[1].length - 1,
      term: match[1].toLowerCase(),
    });
    setShowMentions(true);
  };

  const visibleMentionCandidates = React.useMemo(() => {
    const term = mentionToken?.term ?? "";
    // Já mencionados aparecem no fim (ou some — melhor esconder pra não
    // clicar duas vezes por engano).
    const available = mentionCandidates.filter((m) => !pickedUsers.includes(m.user_id));
    if (!term) return available.slice(0, 8);
    return available
      .filter((m) => {
        const name = (m.full_name ?? m.email ?? "").toLowerCase();
        return name.includes(term);
      })
      .slice(0, 8);
  }, [mentionCandidates, mentionToken?.term, pickedUsers]);

  const pickMention = (candidate: MentionCandidate) => {
    if (!mentionToken) return;
    const el = taRef.current;
    const displayName = candidate.full_name || candidate.email.split("@")[0];
    // Insere "@Nome " (com espaço) no lugar do token. Espaço no fim evita que
    // o próximo caractere digitado grude no nome mencionado.
    const insertion = `@${displayName} `;
    const before = draft.slice(0, mentionToken.start);
    const afterCaret = el?.selectionEnd ?? mentionToken.start + mentionToken.term.length + 1;
    const after = draft.slice(afterCaret);
    const next = (before + insertion + after).slice(0, MAX_CHARS);
    setDraft(next);
    setMentionToken(null);
    setShowMentions(false);
    // Atualiza lista de userIds (deduplicado — pickedUsers já foi filtrado).
    const nextPicked = [...pickedUsers, candidate.user_id];
    setPickedUsers(nextPicked);
    onMentionsChange?.(nextPicked);
    // Reposiciona o caret logo após o espaço.
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const pos = Math.min(before.length + insertion.length, MAX_CHARS);
      el.selectionStart = el.selectionEnd = pos;
    });
  };

  // Fecha popover ao sair para fora ou apertar ESC.
  React.useEffect(() => {
    if (!showMentions) return;
    const onDoc = (e: MouseEvent) => {
      if (
        mentionWrapRef.current &&
        !mentionWrapRef.current.contains(e.target as Node)
      ) {
        setShowMentions(false);
        setMentionToken(null);
      }
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [showMentions]);

  // --- attachments
  const openFilePicker = (cfg: { accept: string; multiple: boolean; capture?: string }) => {
    fileInputCfgRef.current = cfg;
    setShowAttachMenu(false);
    requestAnimationFrame(() => fileInputRef.current?.click());
  };

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const items: AttachmentItem[] = Array.from(files).map((file) => ({
      file,
      previewUrl: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined,
    }));
    setAttachments((prev) => [...prev, ...items]);
  };

  const clearAttachments = () => {
    attachments.forEach((a) => a.previewUrl && URL.revokeObjectURL(a.previewUrl));
    setAttachments([]);
    setCaption("");
  };

  const [sendingAttach, setSendingAttach] = React.useState(false);
  const sendAttachments = async () => {
    if (sendingAttach) return;
    if (!onSendAttachments) {
      toast.error(t("inbox.attachUnavailable"));
      return;
    }
    setSendingAttach(true);
    try {
      await onSendAttachments(attachments.map((a) => a.file), caption);
      clearAttachments();
    } catch (e: any) {
      toast.error(e?.message ?? t("inbox.attachFail"));
    } finally {
      setSendingAttach(false);
    }
  };

  // --- paste image
  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const it of Array.from(items)) {
      if (it.type.startsWith("image/")) {
        e.preventDefault();
        const blob = it.getAsFile();
        if (blob) {
          const file = new File([blob], `pasted-${Date.now()}.png`, { type: blob.type });
          handleFiles({ 0: file, length: 1, item: () => file } as unknown as FileList);
        }
        return;
      }
    }
  };

  // --- recording
  const pickMime = (): string | undefined => {
    if (typeof MediaRecorder === "undefined") return undefined;
    const candidates = [
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/ogg;codecs=opus",
      "audio/mp4",
    ];
    for (const m of candidates) {
      try { if (MediaRecorder.isTypeSupported(m)) return m; } catch {}
    }
    return undefined;
  };

  const startRecording = async () => {
    if (isRecording) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error(t("inbox.micUnavailable"));
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err: any) {
      if (err?.name === "NotAllowedError") toast.error(t("inbox.micDenied"));
      else if (err?.name === "NotFoundError") toast.error(t("inbox.micNotFound"));
      else if (err?.name === "NotReadableError") toast.error(t("inbox.micBusy"));
      else toast.error(t("inbox.micAccessFail"));
      return;
    }
    try {
      const mimeType = pickMime();
      const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recorderRef.current = rec;
      chunksRef.current = [];
      cancelingRef.current = false;
      setIsCancelingRec(false);
      rec.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunksRef.current.push(e.data); };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const ms = Date.now() - recStartRef.current;
        if (cancelingRef.current) {
          chunksRef.current = [];
          return;
        }
        const blob = new Blob(chunksRef.current, { type: mimeType || "audio/webm" });
        chunksRef.current = [];
        if (blob.size > 0) {
          setAudioPreview({ blob, url: URL.createObjectURL(blob), ms });
        } else {
          toast.error(t("inbox.emptyAudio"));
        }
      };
      rec.onerror = () => toast.error(t("inbox.recordError"));
      rec.start(250);
      recStartRef.current = Date.now();
      setRecordMs(0);
      setIsRecording(true);
      recTimerRef.current = window.setInterval(() => {
        setRecordMs(Date.now() - recStartRef.current);
      }, 100);
      recAutoStopRef.current = window.setTimeout(() => {
        stopRecording();
      }, MAX_RECORD_MS);
    } catch (e: any) {
      stream.getTracks().forEach((t) => t.stop());
      toast.error(e?.message ?? t("inbox.recordStartFail"));
    }
  };

  const cleanupRecTimers = () => {
    if (recTimerRef.current) { window.clearInterval(recTimerRef.current); recTimerRef.current = null; }
    if (recAutoStopRef.current) { window.clearTimeout(recAutoStopRef.current); recAutoStopRef.current = null; }
  };

  const stopRecording = () => {
    cleanupRecTimers();
    setIsRecording(false);
    setIsCancelingRec(false);
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") rec.stop();
  };

  const cancelRecording = () => {
    cancelingRef.current = true;
    setIsCancelingRec(true);
    stopRecording();
  };

  const discardAudioPreview = () => {
    if (audioPreview) URL.revokeObjectURL(audioPreview.url);
    setAudioPreview(null);
  };

  const [sendingAudio, setSendingAudio] = React.useState(false);
  const sendAudio = async () => {
    if (sendingAudio || !audioPreview) return;
    if (!onSendAudio) {
      toast.error(t("inbox.audioUnavailable"));
      return;
    }
    setSendingAudio(true);
    const blob = audioPreview.blob;
    discardAudioPreview();
    try {
      await onSendAudio(blob);
    } catch (e: any) {
      toast.error(e?.message ?? t("inbox.audioSendFail"));
    } finally {
      setSendingAudio(false);
    }
  };

  // Mic interactions:
  // - Desktop (mouse): click to start, click again to stop. No long-press.
  // - Touch: tap to start, tap again to stop. Swipe-left while pressing the
  //   stop button cancels (whatsapp-like).
  const isTouchPointer = (e: React.PointerEvent) =>
    e.pointerType === "touch" || e.pointerType === "pen";

  const onMicPointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    pointerStartXRef.current = e.clientX;
    if (isRecording && isTouchPointer(e)) {
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    }
  };

  const onMicPointerMove = (e: React.PointerEvent) => {
    if (!isRecording || !isTouchPointer(e)) return;
    const dx = e.clientX - pointerStartXRef.current;
    setIsCancelingRec(dx < -80);
  };

  const onMicPointerUp = (e: React.PointerEvent) => {
    if (isRecording && isTouchPointer(e)) {
      const dx = e.clientX - pointerStartXRef.current;
      if (dx < -80) { cancelRecording(); return; }
    }
    // Toggle on click (covers mouse + tap)
    if (isRecording) stopRecording();
    else startRecording();
  };

  // ============ RENDER ============

  // ---- Recording mode (replaces composer)
  if (isRecording) {
    const mm = Math.floor(recordMs / 1000 / 60);
    const ss = Math.floor((recordMs / 1000) % 60).toString().padStart(2, "0");
    return (
      <div
        style={{
          background: "var(--bg-surface)",
          borderTop: "1px solid var(--border)",
          padding: "10px 12px",
          display: "flex",
          alignItems: "center",
          gap: 10,
          minHeight: 60,
        }}
      >
        <button
          type="button"
          onClick={cancelRecording}
          aria-label={t("inbox.cancelRecording")}
          style={{
            width: 36, height: 36, borderRadius: "var(--radius-pill)",
            background: "transparent", color: "#EF4444",
            display: "inline-flex", alignItems: "center", justifyContent: "center",
            border: "1px solid var(--border)",
          }}
        >
          <Trash2 size={16} />
        </button>
        <div className="flex-1" style={{ display: "flex", alignItems: "center", gap: 10, color: "var(--text-primary)" }}>
          <span
            style={{
              width: 10, height: 10, borderRadius: "var(--radius-pill)",
              background: "#EF4444",
              animation: "recPulse 1s ease-in-out infinite",
              flexShrink: 0,
            }}
          />
          <span className="font-mono" style={{ fontSize: 13, minWidth: 44 }}>{mm}:{ss}</span>
          <Waveform />
          <span style={{ fontSize: 11, color: isCancelingRec ? "#EF4444" : "var(--text-muted)", marginLeft: "auto" }}>
            {isCancelingRec ? t("inbox.releaseToCancel") : t("inbox.swipeToCancel")}
          </span>
        </div>
        <button
          type="button"
          onPointerDown={onMicPointerDown}
          onPointerMove={onMicPointerMove}
          onPointerUp={onMicPointerUp}
          aria-label={t("inbox.releaseToSend")}
          style={{
            width: 40, height: 40, borderRadius: "var(--radius-pill)",
            background: isCancelingRec ? "#EF4444" : "var(--brand-400)",
            color: "#fff",
            display: "inline-flex", alignItems: "center", justifyContent: "center",
            transition: "background 150ms ease",
          }}
        >
          <Mic size={18} />
        </button>
      </div>
    );
  }

  // ---- Audio preview mode
  if (audioPreview) {
    return (
      <div
        style={{
          background: "var(--bg-surface)",
          borderTop: "1px solid var(--border)",
          padding: "10px 12px",
        }}
      >
        <AudioPreviewPlayer
          url={audioPreview.url}
          ms={audioPreview.ms}
          onDiscard={discardAudioPreview}
          onSend={sendAudio}
        />
      </div>
    );
  }

  return (
    <div ref={composerWrapRef} style={{ position: "relative" }}>
      {/* Alternador responder / nota interna. Botões explícitos, não um ícone
          discreto: o custo de errar aqui é mandar anotação privada ao cliente. */}
      {onModeChange && (
        <div style={{ margin: "0 12px 6px" }}>
          {/* Modos e ação na mesma linha, mas agrupados diferente de propósito:
              Responder/Nota são excludentes e dividem uma moldura ("escolha
              um"); Respostas é ação e fica solta ao lado. Iguais demais e
              clicar em Respostas pareceria trocar o modo. */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <div
              role="tablist"
              aria-label={t("inbox.writeMode")}
              style={{
                display: "inline-flex",
                gap: 2,
                padding: 2,
                borderRadius: "var(--radius-pill)",
                background: "var(--bg-overlay)",
                border: "1px solid var(--border)",
              }}
            >
              {([
                { id: "reply" as const, label: t("inbox.reply") },
                { id: "note" as const, label: t("inbox.internalNote") },
              ]).map((modeTab) => {
                const active = mode === modeTab.id;
                const amber = modeTab.id === "note";
                return (
                  <button
                    key={modeTab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => onModeChange(modeTab.id)}
                    style={{
                      height: 26,
                      padding: "0 12px",
                      borderRadius: "var(--radius-pill)",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                      border: active
                        ? `1px solid ${amber ? "#F59E0B" : "var(--border)"}`
                        : "1px solid transparent",
                      background: active
                        ? amber
                          ? "color-mix(in oklab, #F59E0B 18%, var(--bg-surface))"
                          : "var(--bg-surface)"
                        : "transparent",
                      color: active
                        ? amber
                          ? "#B45309"
                          : "var(--text-primary)"
                        : "var(--text-muted)",
                    }}
                  >
                    {modeTab.label}
                  </button>
                );
              })}
            </div>

            {/* Some no modo nota para acompanhar o atalho `/`, que já se recusa
                a abrir ali — botão vivo com atalho morto confunde mais. */}
            {hasQuickReplies && !isNote && (
              <button
                type="button"
                aria-label={t("inbox.quickRepliesAria")}
                title={t("inbox.quickRepliesHint")}
                onClick={() => {
                  setShowEmoji(false);
                  setShowAttachMenu(false);
                  setSlashToken(null);
                  setShowQuick((v) => !v);
                }}
                style={quickBtn}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background =
                    "color-mix(in oklab, var(--brand-400) 16%, transparent)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background =
                    "color-mix(in oklab, var(--brand-400) 9%, transparent)";
                }}
              >
                <Zap size={14} />
                {t("inbox.quickReplies")}
              </button>
            )}

            {/* Templates do WhatsApp oficial: só aparece em canais Zernio
                (whatsapp_cloud). Some no modo nota, igual às respostas. */}
            {templatesEnabled && !isNote && (
              <button
                type="button"
                aria-label={t("inbox.templatesAria")}
                title={t("inbox.templatesHint")}
                onClick={() => {
                  setShowEmoji(false);
                  setShowAttachMenu(false);
                  setShowQuick(false);
                  setSlashToken(null);
                  onOpenTemplates?.();
                }}
                style={quickBtn}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background =
                    "color-mix(in oklab, var(--brand-400) 16%, transparent)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background =
                    "color-mix(in oklab, var(--brand-400) 9%, transparent)";
                }}
              >
                <LayoutTemplate size={14} />
                {t("inbox.templates")}
              </button>
            )}
            {templatesEnabled && !isNote && onOpenWaInteractive && (
              <button
                type="button"
                aria-label={t("inbox.extraAria")}
                title={t("inbox.extraHint")}
                onClick={() => {
                  setShowEmoji(false);
                  setShowAttachMenu(false);
                  setShowQuick(false);
                  onOpenWaInteractive();
                }}
                style={quickBtn}
              >
                <MousePointerClick size={14} />
                {t("inbox.extra")}
              </button>
            )}

            {/* Catálogo de serviços: agente escolhe um item e insere o texto
                formatado no rascunho (ou envia foto). Só faz sentido no modo
                resposta — nota interna não vaza pro cliente. */}
            {onOpenCatalog && !isNote && (
              <button
                type="button"
                aria-label={t("inbox.catalogAria")}
                title={t("inbox.catalogHint")}
                onClick={() => {
                  setShowEmoji(false);
                  setShowAttachMenu(false);
                  setShowQuick(false);
                  setSlashToken(null);
                  onOpenCatalog();
                }}
                style={quickBtn}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background =
                    "color-mix(in oklab, var(--brand-400) 16%, transparent)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background =
                    "color-mix(in oklab, var(--brand-400) 9%, transparent)";
                }}
              >
                <PackageSearch size={14} />
                {t("inbox.catalog")}
              </button>
            )}
          </div>
          {isNote && (
            <div
              style={{
                marginTop: 4,
                fontSize: 11,
                color: "var(--text-muted)",
                display: "flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              <StickyNote size={11} aria-hidden />
              {t("inbox.noteHint")}
            </div>
          )}
        </div>
      )}

      {/* Reply quote bar */}
      {replyingTo && !isNote && (
        <div
          style={{
            display: "flex",
            alignItems: "stretch",
            gap: 8,
            padding: "8px 10px",
            margin: "0 12px 6px",
            background: "var(--bg-overlay)",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius-card)",
            borderLeft: `3px solid ${replyingTo.isMe ? "var(--brand-400)" : "#9aa3af"}`,
          }}
        >
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: replyingTo.isMe ? "var(--brand-400)" : "var(--text-primary)" }}>
              {replyingTo.author}
            </div>
            <div
              style={{
                fontSize: 13,
                color: "var(--text-muted)",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {replyingTo.content || t("inbox.media")}
            </div>
          </div>
          <button
            type="button"
            aria-label={t("inbox.cancelReply")}
            onClick={onCancelReply}
            style={{
              background: "transparent",
              border: "none",
              cursor: "pointer",
              color: "var(--text-muted)",
              padding: 4,
              display: "flex",
              alignItems: "center",
            }}
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Attachment preview area */}
      {attachments.length > 0 && (
        <AttachmentPreviewBar
          items={attachments}
          caption={caption}
          setCaption={setCaption}
          onCancel={clearAttachments}
          onSend={sendAttachments}
        />
      )}

      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        style={{ display: "none" }}
        accept={fileInputCfgRef.current.accept}
        multiple={fileInputCfgRef.current.multiple}
        {...(fileInputCfgRef.current.capture ? { capture: fileInputCfgRef.current.capture as any } : {})}
        onChange={(e) => { handleFiles(e.target.files); e.target.value = ""; }}
      />

      {/* Emoji picker */}
      {showEmoji && (
        <div
          ref={emojiWrapRef}
          style={{
            position: "absolute",
            bottom: "calc(100% + 8px)",
            left: 8,
            zIndex: 50,
          }}
        >
          <Picker
            data={emojiData}
            onEmojiSelect={insertEmoji}
            theme="dark"
            locale={locale}
            previewPosition="none"
            skinTonePosition="none"
            set="native"
            perLine={8}
            maxFrequentRows={2}
          />
        </div>
      )}

      {/* Respostas rápidas. `!isNote` acompanha o botão: sem isto a lista
          continuaria aberta ao trocar para nota, com o botão já sumido. */}
      {showQuick && hasQuickReplies && !isNote && (
        <div
          ref={quickWrapRef}
          style={{
            position: "absolute",
            bottom: "calc(100% + 8px)",
            left: 8,
            right: 8,
            maxWidth: 420,
            maxHeight: 280,
            overflowY: "auto",
            background: "var(--bg-surface)",
            border: "1px solid var(--border-strong)",
            borderRadius: "var(--radius-modal)",
            boxShadow: "0 12px 28px rgba(0,0,0,0.32)",
            zIndex: 50,
            padding: 6,
          }}
        >
          {visibleQuickReplies.length === 0 ? (
            <div style={{ padding: "10px 8px", fontSize: 12, color: "var(--text-muted)" }}>
              {t("inbox.noQuickReplyHit", { query: slashToken?.term ?? "" })}
            </div>
          ) : (
            visibleQuickReplies.map((qr, i) => (
              <button
                key={qr.id}
                type="button"
                onClick={() => pickQuickReply(qr)}
                style={{
                  display: "block",
                  width: "100%",
                  textAlign: "left",
                  padding: "7px 9px",
                  borderRadius: "var(--radius-card)",
                  border: "none",
                  background: i === 0 && slashToken ? "var(--bg-overlay)" : "transparent",
                  cursor: "pointer",
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = "var(--bg-overlay)")}
                onMouseLeave={(e) =>
                  (e.currentTarget.style.background =
                    i === 0 && slashToken ? "var(--bg-overlay)" : "transparent")
                }
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary)" }}>
                    {qr.title}
                  </span>
                  {qr.shortcut && (
                    <span
                      style={{
                        fontSize: 10,
                        fontFamily: "ui-monospace, monospace",
                        padding: "1px 5px",
                        borderRadius: "var(--radius-sm)",
                        background: "var(--bg-overlay)",
                        color: "var(--text-muted)",
                      }}
                    >
                      /{qr.shortcut}
                    </span>
                  )}
                </div>
                <div
                  className="truncate"
                  style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 1 }}
                >
                  {qr.body}
                </div>
              </button>
            ))
          )}
        </div>
      )}

      {/* Menções (@) — só no modo nota. Estilo espelha o popover de
          respostas rápidas para consistência. */}
      {showMentions && mode === "note" && mentionCandidates.length > 0 && (
        <div
          ref={mentionWrapRef}
          style={{
            position: "absolute",
            bottom: "calc(100% + 8px)",
            left: 8,
            right: 8,
            maxWidth: 320,
            maxHeight: 260,
            overflowY: "auto",
            background: "var(--bg-surface)",
            border: "1px solid var(--border-strong)",
            borderRadius: "var(--radius-modal)",
            boxShadow: "0 12px 28px rgba(0,0,0,0.32)",
            zIndex: 50,
            padding: 6,
          }}
        >
          {visibleMentionCandidates.length === 0 ? (
            <div style={{ padding: "10px 8px", fontSize: 12, color: "var(--text-muted)" }}>
              {t("inbox.noMemberHit", { query: mentionToken?.term ?? "" })}
            </div>
          ) : (
            visibleMentionCandidates.map((m, i) => (
              <button
                key={m.user_id}
                type="button"
                onClick={() => pickMention(m)}
                style={{
                  display: "block",
                  width: "100%",
                  textAlign: "left",
                  padding: "7px 9px",
                  borderRadius: "var(--radius-card)",
                  border: "none",
                  background: i === 0 ? "var(--bg-overlay)" : "transparent",
                  cursor: "pointer",
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = "var(--bg-overlay)")}
                onMouseLeave={(e) =>
                  (e.currentTarget.style.background = i === 0 ? "var(--bg-overlay)" : "transparent")
                }
              >
                <div
                  style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary)" }}
                >
                  {m.full_name || m.email.split("@")[0]}
                </div>
                {m.full_name && (
                  <div className="truncate" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                    {m.email}
                  </div>
                )}
              </button>
            ))
          )}
        </div>
      )}

      {/* Attachment popover */}
      {showAttachMenu && (
        <div
          ref={attachWrapRef}
          style={{
            position: "absolute",
            bottom: "calc(100% + 8px)",
            left: 12,
            zIndex: 50,
            background: "var(--bg-surface)",
            border: "1px solid var(--border-strong)",
            borderRadius: "var(--radius-modal)",
            padding: 12,
            display: "flex",
            gap: 14,
            boxShadow: "0 12px 28px rgba(0,0,0,0.32)",
            animation: "fadeSlideIn 150ms ease-out",
          }}
        >
          <AttachOption
            color="#7C3AED"
            icon={<ImageIcon size={20} />}
            label={t("inbox.mediaImage")}
            onClick={() => openFilePicker({ accept: "image/*", multiple: true })}
          />
          <AttachOption
            color="#3B82F6"
            icon={<FileText size={20} />}
            label={t("inbox.mediaDocument")}
            onClick={() => openFilePicker({ accept: ".pdf,.doc,.docx,.xls,.xlsx,.txt,.zip", multiple: false })}
          />
          <AttachOption
            color="#EF4444"
            icon={<Camera size={20} />}
            label={t("inbox.attachCamera")}
            onClick={() => openFilePicker({ accept: "image/*", multiple: false, capture: "environment" })}
          />
        </div>
      )}

      {/* Composer bar */}
      <div
        style={{
          background: "var(--bg-surface)",
          borderTop: "1px solid var(--border)",
          padding: "10px 12px",
          display: "flex",
          alignItems: "flex-end",
          gap: 8,
        }}
      >
        {/* Bubble — âmbar no modo nota. A cor da caixa inteira é o sinal que o
            olho pega sem ler; o toggle sozinho não basta. */}
        <div
          style={{
            flex: 1,
            background: isNote
              ? "color-mix(in oklab, #F59E0B 12%, var(--bg-surface))"
              : "var(--bg-surface)",
            border: `1px solid ${isNote ? "#F59E0B" : "var(--border-strong)"}`,
            borderRadius: 24,
            padding: "8px 14px",
            display: "flex",
            alignItems: "flex-end",
            gap: 8,
            minHeight: 40,
          }}
        >
          <button
            type="button"
            aria-label={t("inbox.emoji")}
            onClick={() => { setShowAttachMenu(false); setShowEmoji((v) => !v); }}
            style={iconBtn}
            onMouseEnter={(e) => (e.currentTarget.style.color = "var(--text-primary)")}
            onMouseLeave={(e) => (e.currentTarget.style.color = "var(--text-muted)")}
          >
            <Smile size={20} />
          </button>
          {/* Anexo e microfone somem no modo nota — não ficam desabilitados.
              Eles chamam onSendAttachments/onSendAudio, que vão DIRETO para a
              Evolution sem passar pelo onSend do pai; desabilitado vaza no
              primeiro refactor que remover o `disabled`. Nota v1 é texto. */}
          {!isNote && (
            <>
              <button
                type="button"
                aria-label={t("inbox.attach")}
                onClick={() => { setShowEmoji(false); setShowAttachMenu(false); openFilePicker({ accept: "image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip,.rar,.csv", multiple: true }); }}
                style={iconBtn}
                onMouseEnter={(e) => (e.currentTarget.style.color = "var(--text-primary)")}
                onMouseLeave={(e) => (e.currentTarget.style.color = "var(--text-muted)")}
              >
                <Paperclip size={20} />
              </button>
            </>
          )}
          <textarea
            ref={taRef}
            value={draft}
            onChange={(e) => {
              const v = e.target.value.slice(0, MAX_CHARS);
              setDraft(v);
              const caret = e.target.selectionStart ?? v.length;
              detectSlash(v, caret);
              detectMention(v, caret);
              // Presence: só marca "digitando" no modo resposta — nota interna
              // é privada da equipe, sem sentido mostrar pra outros que a IA
              // ou o cliente pudessem inferir. Manda `false` no draft vazio
              // pra desligar imediatamente (o auto-off do hook demoraria 3s).
              if (mode === "reply") onTyping?.(v.trim().length > 0);
            }}
            onKeyDown={(e) => {
              // Com o picker aberto pelo "/", Enter escolhe a primeira opção em
              // vez de enviar — senão o agente manda "/bomdia" para o cliente.
              if (showQuick && slashToken && visibleQuickReplies.length > 0 && e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                pickQuickReply(visibleQuickReplies[0]);
                return;
              }
              // Análogo pra menção: Enter escolhe o primeiro candidato em vez
              // de enviar uma nota com `@joao` cru (sem virar menção real).
              if (showMentions && mentionToken && visibleMentionCandidates.length > 0 && e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                pickMention(visibleMentionCandidates[0]);
                return;
              }
              if (e.key === "Escape" && showMentions) {
                e.preventDefault();
                setShowMentions(false);
                setMentionToken(null);
                return;
              }
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                onSend();
              }
            }}
            onPaste={handlePaste}
            placeholder={
              isNote
                ? t("inbox.composerNoteHint")
                : hasQuickReplies
                  ? t("inbox.composerHint")
                  : t("inbox.composerPlaceholder")
            }
            rows={1}
            className="chat-input-textarea"
            style={{
              flex: 1,
              background: "transparent",
              border: "none",
              outline: "none",
              color: "var(--text-primary)",
              fontSize: 14,
              lineHeight: "20px",
              fontFamily: "inherit",
              padding: 0,
              minHeight: 20,
              maxHeight: 120,
              alignSelf: "center",
              resize: "none",
              overflow: "hidden",
            }}
          />
          {/* Microfone à direita do campo, como no WhatsApp — fica ao lado do
              botão de enviar, que é a ação irmã dele. */}
          {!isNote && (
            <button
              type="button"
              aria-label={isRecording ? t("inbox.stopRecording") : t("inbox.recordAudio")}
              onPointerDown={onMicPointerDown}
              onPointerMove={onMicPointerMove}
              onPointerUp={onMicPointerUp}
              style={iconBtn}
              onMouseEnter={(e) => (e.currentTarget.style.color = "var(--text-primary)")}
              onMouseLeave={(e) => (e.currentTarget.style.color = "var(--text-muted)")}
            >
              <Mic size={20} />
            </button>
          )}
        </div>

        {/* Agendar: só faz sentido no modo resposta (nota interna nunca sai
            do sistema — agendar uma nota é o mesmo que criar agora). Fica
            sempre visível (desabilitado sem texto) — escondido só some quando
            o usuário digita, e quem nunca escreveu nunca descobre que a
            função existe. */}
        {onSchedule && !isNote && (
          <button
            type="button"
            onClick={hasText ? onSchedule : undefined}
            disabled={!hasText}
            aria-label={t("inbox.scheduleSendAria")}
            title={hasText ? t("inbox.scheduleSendTitle") : t("inbox.scheduleSendHint")}
            style={{
              width: 32,
              height: 32,
              borderRadius: "var(--radius-pill)",
              background: "transparent",
              color: "var(--text-muted)",
              border: "1px solid var(--border)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              alignSelf: "flex-end",
              marginBottom: 4,
              cursor: hasText ? "pointer" : "not-allowed",
              opacity: hasText ? 1 : 0.45,
              transition: "color 150ms ease, background 150ms ease, opacity 150ms ease",
            }}
            onMouseEnter={(e) => {
              if (!hasText) return;
              e.currentTarget.style.color = "var(--brand-400)";
              e.currentTarget.style.background = "var(--bg-overlay)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = "var(--text-muted)";
              e.currentTarget.style.background = "transparent";
            }}
          >
            <Clock size={16} />
          </button>
        )}

        {/* Botão de ação. No modo nota muda cor E ícone: a memória muscular
            mira a forma, então trocar só a cor não protege. */}
        <button
          type="button"
          aria-label={isNote ? t("inbox.saveNote") : t("inbox.send")}
          onClick={onSend}
          disabled={!hasText}
          style={{
            width: 40, height: 40, borderRadius: "var(--radius-pill)",
            background: isNote ? "#F59E0B" : "var(--brand-400)",
            color: "#fff",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            alignSelf: "flex-end",
            transition: "transform 150ms ease, background 150ms ease, opacity 150ms ease",
            cursor: hasText ? "pointer" : "not-allowed",
            opacity: hasText ? 1 : 0.45,
            border: "none",
          }}
          onMouseEnter={(e) => {
            if (!hasText) return;
            e.currentTarget.style.background = isNote ? "#D97706" : "var(--brand-600)";
            e.currentTarget.style.transform = "scale(1.05)";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = isNote ? "#F59E0B" : "var(--brand-400)";
            e.currentTarget.style.transform = "scale(1)";
          }}
          onMouseDown={(e) => { if (hasText) e.currentTarget.style.transform = "scale(0.95)"; }}
          onMouseUp={(e) => { if (hasText) e.currentTarget.style.transform = "scale(1.05)"; }}
        >
          {isNote ? <StickyNote size={18} /> : <Send size={18} />}
        </button>
      </div>

      {nearLimit && (
        <div
          style={{
            padding: "0 16px 6px",
            fontSize: 11,
            textAlign: "right",
            color: draft.length >= MAX_CHARS ? "#EF4444" : "var(--text-muted)",
            background: "var(--bg-surface)",
          }}
        >
          {draft.length} / {MAX_CHARS}
        </div>
      )}
    </div>
  );
}

const iconBtn: React.CSSProperties = {
  background: "transparent",
  border: "none",
  color: "var(--text-muted)",
  cursor: "pointer",
  padding: 0,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  alignSelf: "flex-end",
  marginBottom: 2,
  transition: "color 120ms ease",
  flexShrink: 0,
};

/**
 * Respostas rápidas destoa dos demais de propósito: cor da marca, fundo e
 * rótulo. É a única ação que o atendente não descobre sozinho — emoji, anexo
 * e áudio são ícones universais, "raio" não significa nada. Vive na linha dos
 * modos, não na barra de ícones do composer.
 */
const quickBtn: React.CSSProperties = {
  background: "color-mix(in oklab, var(--brand-400) 9%, transparent)",
  border: "1px solid color-mix(in oklab, var(--brand-400) 28%, transparent)",
  color: "var(--brand-400)",
  cursor: "pointer",
  padding: "0 8px",
  height: 26,
  borderRadius: "var(--radius-pill)",
  display: "inline-flex",
  alignItems: "center",
  gap: 4,
  fontSize: 12,
  fontWeight: 600,
  whiteSpace: "nowrap",
  transition: "background 120ms ease",
  flexShrink: 0,
};

function AttachOption({
  color, icon, label, onClick,
}: { color: string; icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        display: "flex", flexDirection: "column", alignItems: "center", gap: 6,
        background: "transparent", border: "none", cursor: "pointer", padding: 4,
      }}
    >
      <span
        style={{
          width: 48, height: 48, borderRadius: "var(--radius-pill)",
          background: color, color: "#fff",
          display: "inline-flex", alignItems: "center", justifyContent: "center",
          transition: "transform 120ms ease",
        }}
        onMouseEnter={(e) => ((e.currentTarget as HTMLElement).style.transform = "scale(1.08)")}
        onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.transform = "scale(1)")}
      >
        {icon}
      </span>
      <span style={{ fontSize: 10, color: "var(--text-muted)" }}>{label}</span>
    </button>
  );
}

function Waveform() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 2, height: 20, flex: 1 }}>
      {Array.from({ length: 24 }).map((_, i) => (
        <span
          key={i}
          style={{
            width: 2,
            background: "var(--brand-400)",
            borderRadius: 2,
            animation: `recBar 0.9s ease-in-out ${i * 60}ms infinite`,
          }}
        />
      ))}
    </div>
  );
}

function AttachmentPreviewBar({
  items, caption, setCaption, onCancel, onSend,
}: {
  items: AttachmentItem[];
  caption: string;
  setCaption: (v: string) => void;
  onCancel: () => void;
  onSend: () => void;
}) {
  const { t } = useLocale();
  const visible = items.slice(0, 4);
  const extra = items.length - visible.length;
  const first = items[0]?.file;
  const sizeKb = first ? Math.round(first.size / 1024) : 0;

  return (
    <div
      style={{
        background: "var(--bg-surface)",
        borderTop: "1px solid var(--border)",
        padding: "10px 12px",
        display: "flex",
        flexDirection: "column",
        gap: 8,
        animation: "fadeSlideIn 150ms ease-out",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <button
          type="button"
          onClick={onCancel}
          aria-label={t("inbox.cancelAttach")}
          style={{
            width: 24, height: 24, borderRadius: "var(--radius-pill)",
            background: "var(--bg-overlay)", color: "var(--text-muted)",
            display: "inline-flex", alignItems: "center", justifyContent: "center",
            border: "1px solid var(--border)",
          }}
        >
          <X size={12} />
        </button>
        <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
          {items.length === 1 ? "Arquivo selecionado" : `${items.length} arquivos`}
        </span>
      </div>

      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(visible.length, 2)}, 60px)`, gap: 4 }}>
          {visible.map((it, i) => (
            <div
              key={i}
              style={{
                width: 60, height: 60, borderRadius: "var(--radius-card)", overflow: "hidden",
                background: "var(--bg-overlay)",
                border: "1px solid var(--border)",
                display: "flex", alignItems: "center", justifyContent: "center",
                position: "relative",
              }}
            >
              {it.previewUrl ? (
                <img src={it.previewUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              ) : (
                <FileText size={24} color="var(--text-muted)" />
              )}
              {i === visible.length - 1 && extra > 0 && (
                <div
                  style={{
                    position: "absolute", inset: 0,
                    background: "rgba(0,0,0,0.55)", color: "#fff",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    fontSize: 13, fontWeight: 600,
                  }}
                >
                  +{extra}
                </div>
              )}
            </div>
          ))}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {first?.name}
          </div>
          <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
            {sizeKb} KB · {first?.type || t("inbox.file")}
          </div>
        </div>
      </div>

      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <input
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder={t("inbox.captionPlaceholder")}
          style={{
            flex: 1,
            background: "var(--bg-overlay)",
            border: "1px solid var(--border-strong)",
            borderRadius: 20,
            padding: "8px 14px",
            color: "var(--text-primary)",
            fontSize: 13,
            outline: "none",
          }}
        />
        <button
          type="button"
          onClick={onSend}
          aria-label={t("inbox.sendAttach")}
          style={{
            width: 40, height: 40, borderRadius: "var(--radius-pill)",
            background: "var(--brand-400)", color: "#fff",
            display: "inline-flex", alignItems: "center", justifyContent: "center",
            border: "none", cursor: "pointer",
          }}
        >
          <Send size={18} />
        </button>
      </div>
    </div>
  );
}

function AudioPreviewPlayer({
  url, ms, onDiscard, onSend,
}: { url: string; ms: number; onDiscard: () => void; onSend: () => void }) {
  const { t } = useLocale();
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = React.useState(false);
  const total = Math.max(1, Math.round(ms / 1000));
  const mm = Math.floor(total / 60);
  const ss = (total % 60).toString().padStart(2, "0");
  const toggle = () => {
    const a = audioRef.current;
    if (!a) return;
    if (playing) { a.pause(); setPlaying(false); }
    else { a.play(); setPlaying(true); }
  };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <audio ref={audioRef} src={url} onEnded={() => setPlaying(false)} />
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? t("inbox.pause") : t("inbox.play")}
        style={{
          width: 40, height: 40, borderRadius: "var(--radius-pill)",
          background: "var(--bg-overlay)", color: "var(--text-primary)",
          border: "1px solid var(--border)",
          display: "inline-flex", alignItems: "center", justifyContent: "center",
        }}
      >
        {playing ? <Pause size={16} /> : <Play size={16} />}
      </button>
      <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 2, height: 20 }}>
        {Array.from({ length: 32 }).map((_, i) => (
          <span key={i} style={{
            flex: 1, background: i < 22 ? "var(--brand-400)" : "var(--border-strong)",
            height: `${30 + ((i * 17) % 70)}%`, borderRadius: 2,
          }} />
        ))}
      </div>
      <span className="font-mono" style={{ fontSize: 12, color: "var(--text-muted)", minWidth: 36 }}>{mm}:{ss}</span>
      <button
        type="button"
        onClick={onDiscard}
        aria-label={t("inbox.discardAudio")}
        style={{
          width: 36, height: 36, borderRadius: "var(--radius-pill)",
          background: "transparent", color: "#EF4444",
          border: "1px solid var(--border)",
          display: "inline-flex", alignItems: "center", justifyContent: "center",
        }}
      >
        <Trash2 size={16} />
      </button>
      <button
        type="button"
        onClick={onSend}
        aria-label={t("inbox.sendAudio")}
        style={{
          width: 40, height: 40, borderRadius: "var(--radius-pill)",
          background: "var(--brand-400)", color: "#fff",
          display: "inline-flex", alignItems: "center", justifyContent: "center",
          border: "none",
        }}
      >
        <Send size={18} />
      </button>
    </div>
  );
}
