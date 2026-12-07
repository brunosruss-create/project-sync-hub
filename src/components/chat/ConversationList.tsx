import * as React from "react";
import { Search, Plus, StickyNote, Loader2, SlidersHorizontal, X, Megaphone } from "lucide-react";
import { Link } from "@tanstack/react-router";
import {
  type ContactCard as Contact,
  type KanbanColumnDef,
  formatRelative,
  textIncludes,
} from "@/features/inbox/data";
import { supabase } from "@/integrations/supabase/client";
import {
  MIN_SEARCH_LEN,
  SEARCH_LIMIT,
  escapeLike,
  snippet,
  type MessageHit,
} from "@/lib/message-search";
import { ConversationListItem } from "./ConversationListItem";
import {
  channelGroupsForPlan,
  DEFAULT_WORKSPACE_CAPABILITIES,
  inboxChannelGroup,
  INBOX_CHANNEL_GROUP_LABELS,
  matchesConversationScope,
  type InboxChannelGroup,
  type WorkspaceCapabilities,
} from "@/lib/workspace-capabilities";
import { inboxEmptyCopy, type InboxConnectionDetail } from "@/lib/inbox-connection";
import { useLocale } from "@/i18n/locale-provider";
import { useRole } from "@/hooks/use-role";

type Filter = "all" | "mine" | "unassigned" | "resolved";

export function ConversationList({
  contacts,
  columns,
  activeId,
  currentUserId,
  onSelect,
  onNewContact,
  caps = DEFAULT_WORKSPACE_CAPABILITIES,
  isSuperAdmin = false,
  connection,
}: {
  contacts: Contact[];
  columns: KanbanColumnDef[];
  activeId: string | null;
  currentUserId: string | null;
  onSelect: (id: string) => void;
  onNewContact: () => void;
  caps?: WorkspaceCapabilities;
  isSuperAdmin?: boolean;
  connection?: InboxConnectionDetail;
}) {
  const { t, locale } = useLocale();
  const { isManager } = useRole();
  const [query, setQuery] = React.useState("");
  const [filter, setFilter] = React.useState<Filter>("all");
  const [onlyUnread, setOnlyUnread] = React.useState(false);
  const [onlyUrgent, setOnlyUrgent] = React.useState(false);
  const [channelFilter, setChannelFilter] = React.useState<InboxChannelGroup | "all">("all");
  const [tagFilter, setTagFilter] = React.useState<string | null>(null);
  // Qualificação do lead (vendedor decide; "customer" é automático).
  const [leadFilter, setLeadFilter] = React.useState<
    "all" | "new" | "qualified" | "disqualified" | "customer"
  >("all");
  const [advancedOpen, setAdvancedOpen] = React.useState(false);
  const [hits, setHits] = React.useState<MessageHit[] | null>(null);
  const [searching, setSearching] = React.useState(false);

  const planChannelGroups = React.useMemo(
    () => channelGroupsForPlan(caps, isSuperAdmin),
    [caps, isSuperAdmin],
  );

  const availableTags = React.useMemo(() => {
    const set = new Set<string>();
    for (const c of contacts) for (const t of c.tags ?? []) set.add(t);
    return Array.from(set).sort((a, b) => a.localeCompare(b, locale === "en" ? "en" : locale === "es" ? "es" : "pt-BR"));
  }, [contacts, locale]);

  const showChannelFilter = planChannelGroups.length > 1;
  const advancedActive = channelFilter !== "all" || !!tagFilter || leadFilter !== "all";

  // Fecha popover ao clicar fora.
  const advancedRef = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => {
    if (!advancedOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (advancedRef.current && !advancedRef.current.contains(e.target as Node)) {
        setAdvancedOpen(false);
      }
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [advancedOpen]);

  React.useEffect(() => {
    if (channelFilter !== "all" && !planChannelGroups.includes(channelFilter)) {
      setChannelFilter("all");
    }
  }, [channelFilter, planChannelGroups]);

  /**
   * Busca no conteúdo das mensagens, complementando o filtro local acima —
   * que só enxerga nome, telefone e a ÚLTIMA mensagem.
   *
   * Server-side com `.ilike`, que parametriza o valor. Nunca interpolar o
   * termo numa string de `.or()`: é input livre do usuário.
   *
   * O escopo vem da RLS, não de filtro daqui: um atendente só encontra nas
   * conversas atribuídas a ele, sem código extra.
   */
  React.useEffect(() => {
    const term = query.trim();
    if (term.length < MIN_SEARCH_LEN) {
      setHits(null);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const t = setTimeout(async () => {
      const { data, error } = await supabase
        .from("messages")
        .select("id,contact_id,content,created_at,is_internal")
        .ilike("content", `%${escapeLike(term)}%`)
        .order("created_at", { ascending: false })
        .limit(SEARCH_LIMIT);
      if (cancelled) return;
      if (error) {
        console.warn("[busca] falha ao buscar mensagens:", error.message);
        setHits([]);
      } else {
        setHits((data ?? []) as MessageHit[]);
      }
      setSearching(false);
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query]);

  const contactsById = React.useMemo(() => {
    const m = new Map<string, Contact>();
    contacts.forEach((c) => m.set(c.id, c));
    return m;
  }, [contacts]);

  // Mensagem de contato que já apareceu na lista de cima seria resultado
  // duplicado — o valor da busca está em achar o que o filtro local não acha.
  const visibleHits = React.useMemo(() => {
    if (!hits) return [];
    return hits.filter((h) => contactsById.has(h.contact_id));
  }, [hits, contactsById]);

  const filtered = React.useMemo(() => {
    return contacts.filter((c) => {
      if (!matchesConversationScope(c.kanban_column, filter)) return false;
      if (filter === "mine" && c.assignedAgent !== (currentUserId ?? "")) return false;
      if (filter === "unassigned" && c.assignedAgent) return false;
      if (onlyUnread && !c.isUnread) return false;
      if (onlyUrgent && c.priority !== "urgent") return false;
      if (channelFilter !== "all" && inboxChannelGroup(c.channel) !== channelFilter) return false;
      if (tagFilter && !(c.tags ?? []).includes(tagFilter)) return false;
      if (leadFilter !== "all" && (c.lead_status ?? "new") !== leadFilter) return false;
      if (query) {
        if (
          !textIncludes(c.name, query) &&
          !textIncludes(c.phone, query) &&
          !textIncludes(c.lastMessage, query)
        )
          return false;
      }
      return true;
    });
  }, [
    contacts,
    filter,
    onlyUnread,
    onlyUrgent,
    channelFilter,
    tagFilter,
    leadFilter,
    query,
    currentUserId,
  ]);

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        background: "var(--bg-surface)",
        overflow: "hidden",
      }}
    >
      {/* Header — sem borda embaixo de propósito, pra emendar com a busca
          como uma superfície só (padrão do WhatsApp Web). */}
      <div
        className="flex items-center justify-between"
        style={{
          padding: "12px 14px",
          gap: 8,
        }}
      >
        <h2
          style={{
            fontSize: 15,
            fontWeight: 700,
            letterSpacing: "-0.01em",
            color: "var(--text-primary)",
            margin: 0,
          }}
        >
          {t("inbox.title")}
        </h2>
        <div className="flex items-center" style={{ gap: 6 }}>
        {isManager ? (
        <Link
          to="/conversations/broadcast"
          aria-label={t("inbox.broadcast")}
          title={t("inbox.broadcast")}
          className="inline-flex items-center justify-center"
          style={{
            width: 30,
            height: 30,
            borderRadius: "var(--radius-pill)",
            background: "transparent",
            color: "var(--text-primary)",
            border: "1px solid var(--border)",
            flexShrink: 0,
          }}
        >
          <Megaphone size={14} />
        </Link>
        ) : null}
        <button
          type="button"
          onClick={onNewContact}
          aria-label={t("inbox.newContact")}
          title={t("inbox.newContact")}
          className="inline-flex items-center justify-center"
          style={{
            width: 30,
            height: 30,
            borderRadius: "var(--radius-pill)",
            background: "var(--brand-400)",
            color: "#fff",
            border: "none",
            cursor: "pointer",
            flexShrink: 0,
          }}
        >
          <Plus size={16} />
        </button>
        </div>
      </div>

      {/* Busca */}
      <div style={{ padding: "8px 10px" }}>
        <div
          className="flex items-center"
          style={{
            gap: 6,
            background: "var(--bg-base)",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius-control)",
            padding: "6px 10px",
          }}
        >
          <Search size={14} style={{ color: "var(--text-muted)" }} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("inbox.searchPlaceholder")}
            style={{
              flex: 1,
              border: "none",
              background: "transparent",
              outline: "none",
              fontSize: 13,
              color: "var(--text-primary)",
            }}
          />
        </div>
      </div>

      {/* Filtros — abas lineares (como Relatórios). Escopo numa linha;
          toggles e avançado na seguinte, sem pílula. */}
      <div
        className="flex items-center"
        role="tablist"
        style={{
          gap: 4,
          padding: "0 10px",
          borderBottom: "1px solid var(--border)",
          overflowX: "auto",
        }}
      >
        {([
          { id: "all", label: t("inbox.filterAll") },
          { id: "mine", label: t("inbox.filterMine") },
          { id: "unassigned", label: t("inbox.filterUnassigned") },
          { id: "resolved", label: t("inbox.filterResolved") },
        ] as const).map((f) => {
          const active = filter === f.id;
          return (
            <FilterTab
              key={f.id}
              label={f.label}
              active={active}
              onClick={() => setFilter(f.id)}
            />
          );
        })}
      </div>

      <div
        className="flex items-center"
        style={{
          gap: 8,
          padding: "6px 10px 10px",
          flexWrap: "wrap",
          position: "relative",
        }}
      >
        <FilterTab
          label={t("inbox.unread")}
          active={onlyUnread}
          onClick={() => setOnlyUnread((v) => !v)}
        />
        <FilterTab
          label={t("inbox.urgent")}
          active={onlyUrgent}
          onClick={() => setOnlyUrgent((v) => !v)}
        />

        <div ref={advancedRef} style={{ position: "relative" }}>
          <button
            type="button"
            onClick={() => setAdvancedOpen((v) => !v)}
            className="inline-flex items-center"
            aria-haspopup="dialog"
            aria-expanded={advancedOpen}
            style={{
              gap: 6,
              height: 32,
              padding: "0 8px",
              fontSize: 12,
              fontWeight: 500,
              background: "transparent",
              color: advancedActive || advancedOpen ? "var(--brand-400)" : "var(--text-muted)",
              border: "none",
              borderBottom:
                advancedActive || advancedOpen
                  ? "2px solid var(--brand-400)"
                  : "2px solid transparent",
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            <SlidersHorizontal size={12} />
            {t("inbox.filters")}
            {advancedActive && (
              <span
                aria-hidden
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: "50%",
                  background: "var(--brand-400)",
                  marginLeft: 2,
                }}
              />
            )}
          </button>
          {advancedOpen && (
            <div
              role="dialog"
              style={{
                position: "absolute",
                top: "calc(100% + 6px)",
                right: 0,
                minWidth: 220,
                maxWidth: 260,
                background: "var(--bg-surface)",
                border: "1px solid var(--border)",
                borderRadius: "var(--radius-lg, 10px)",
                boxShadow: "0 8px 20px rgba(0,0,0,0.12)",
                padding: 10,
                zIndex: 10,
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: 10.5,
                    fontWeight: 600,
                    textTransform: "uppercase",
                    letterSpacing: "0.05em",
                    color: "var(--text-muted)",
                    marginBottom: 4,
                  }}
                >
                  {t("inbox.lead.title")}
                </div>
                <div className="flex" style={{ gap: 4, flexWrap: "wrap" }}>
                  {(["all", "new", "qualified", "disqualified", "customer"] as const).map((v) => (
                    <FilterTab
                      key={v}
                      label={v === "all" ? t("inbox.filterAll") : t(`inbox.lead.${v}`)}
                      active={leadFilter === v}
                      onClick={() => setLeadFilter(v)}
                    />
                  ))}
                </div>
              </div>

              {showChannelFilter && (
                <div>
                  <div
                    style={{
                      fontSize: 10.5,
                      fontWeight: 600,
                      textTransform: "uppercase",
                      letterSpacing: "0.05em",
                      color: "var(--text-muted)",
                      marginBottom: 4,
                    }}
                  >
                    {t("inbox.channel")}
                  </div>
                  <div className="flex" style={{ gap: 4, flexWrap: "wrap" }}>
                    <FilterTab
                      label={t("inbox.filterAll")}
                      active={channelFilter === "all"}
                      onClick={() => setChannelFilter("all")}
                    />
                    {planChannelGroups.map((ch) => (
                      <FilterTab
                        key={ch}
                        label={INBOX_CHANNEL_GROUP_LABELS[ch]}
                        active={channelFilter === ch}
                        onClick={() => setChannelFilter(ch)}
                      />
                    ))}
                  </div>
                </div>
              )}

              {availableTags.length > 0 && (
                <div>
                  <div
                    className="flex items-center justify-between"
                    style={{ marginBottom: 4 }}
                  >
                    <span
                      style={{
                        fontSize: 10.5,
                        fontWeight: 600,
                        textTransform: "uppercase",
                        letterSpacing: "0.05em",
                        color: "var(--text-muted)",
                      }}
                    >
                    {t("inbox.tag")}
                    </span>
                    {tagFilter && (
                      <button
                        type="button"
                        onClick={() => setTagFilter(null)}
                        aria-label={t("inbox.clearTag")}
                        className="inline-flex items-center"
                        style={{
                          gap: 2,
                          fontSize: 10.5,
                          color: "var(--text-muted)",
                          background: "transparent",
                          border: "none",
                          cursor: "pointer",
                        }}
                      >
                        <X size={10} />
                        {t("inbox.clear")}
                      </button>
                    )}
                  </div>
                  <div
                    className="flex"
                    style={{ gap: 4, flexWrap: "wrap", maxHeight: 140, overflowY: "auto" }}
                  >
                    {availableTags.map((tagName) => (
                      <FilterTab
                        key={tagName}
                        label={tagName}
                        active={tagFilter === tagName}
                        onClick={() => setTagFilter(tagFilter === tagName ? null : tagName)}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Lista */}
      <div style={{ flex: 1, overflowY: "auto" }}>
        {filtered.length === 0 && visibleHits.length === 0 && !searching ? (
          <ConversationListEmpty
            query={query}
            hasContacts={contacts.length > 0}
            connection={connection}
          />
        ) : (
          filtered.map((c) => (
            <ConversationListItem
              key={c.id}
              contact={c}
              columns={columns}
              active={c.id === activeId}
              onClick={() => onSelect(c.id)}
            />
          ))
        )}

        {/* Resultados dentro das mensagens — o que o filtro acima não alcança */}
        {query.trim().length >= MIN_SEARCH_LEN && (
          <>
            <div
              className="flex items-center"
              style={{
                gap: 6,
                padding: "10px 14px 6px",
                fontSize: 11,
                fontWeight: 600,
                textTransform: "uppercase",
                letterSpacing: "0.05em",
                color: "var(--text-muted)",
                borderTop: filtered.length > 0 ? "1px solid var(--border)" : "none",
              }}
            >
              {t("inbox.inMessages")}
              {searching && <Loader2 size={11} className="animate-spin" />}
              {!searching && visibleHits.length > 0 && (
                <span style={{ fontWeight: 400 }}>
                  ({visibleHits.length}
                  {visibleHits.length === SEARCH_LIMIT ? "+" : ""})
                </span>
              )}
            </div>

            {!searching && visibleHits.length === 0 ? (
              <div style={{ padding: "4px 14px 14px", fontSize: 12, color: "var(--text-muted)" }}>
                {t("inbox.noMessageHit", { query: query.trim() })}
              </div>
            ) : (
              visibleHits.map((h) => {
                const c = contactsById.get(h.contact_id)!;
                const s = snippet(h.content ?? "", query.trim());
                return (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => onSelect(h.contact_id)}
                    style={{
                      display: "block",
                      width: "100%",
                      textAlign: "left",
                      padding: "8px 14px",
                      border: "none",
                      borderBottom: "1px solid var(--border)",
                      background: "transparent",
                      cursor: "pointer",
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = "var(--bg-overlay)")}
                    onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                  >
                    <div className="flex items-center" style={{ gap: 6 }}>
                      <span
                        className="truncate"
                        style={{ fontSize: 12.5, fontWeight: 600, color: "var(--text-primary)" }}
                      >
                        {c.name}
                      </span>
                      {/* Nota interna aparece na busca — o atendente deve achar
                          as próprias anotações — mas marcada, para ninguém
                          citar uma delas para o cliente por engano. */}
                      {h.is_internal && (
                        <span
                          className="flex items-center"
                          style={{
                            gap: 3,
                            fontSize: 9.5,
                            fontWeight: 600,
                            padding: "1px 5px",
                            borderRadius: "var(--radius-pill)",
                            background: "color-mix(in oklab, #F59E0B 18%, transparent)",
                            color: "#B45309",
                            flexShrink: 0,
                          }}
                        >
                          <StickyNote size={9} aria-hidden />
                          {t("inbox.note")}
                        </span>
                      )}
                      <span style={{ marginLeft: "auto", fontSize: 10.5, color: "var(--text-muted)", flexShrink: 0 }}>
                        {formatRelative(new Date(h.created_at), locale)}
                      </span>
                    </div>
                    <div
                      className="truncate"
                      style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 1 }}
                    >
                      {s.before}
                      <mark
                        style={{
                          background: "color-mix(in oklab, var(--brand-400) 28%, transparent)",
                          color: "var(--text-primary)",
                          borderRadius: 2,
                          padding: "0 1px",
                        }}
                      >
                        {s.hit}
                      </mark>
                      {s.after}
                    </div>
                  </button>
                );
              })
            )}
          </>
        )}
      </div>
    </div>
  );
}

function ConversationListEmpty({
  query,
  hasContacts,
  connection,
}: {
  query: string;
  hasContacts: boolean;
  connection?: InboxConnectionDetail;
}) {
  const { t, locale } = useLocale();
  const copy = connection ? inboxEmptyCopy(connection, locale) : null;
  return (
    <div
      style={{
        padding: 24,
        textAlign: "center",
        fontSize: 12.5,
        color: "var(--text-muted)",
      }}
    >
      {query.trim().length > 0 && query.trim().length < MIN_SEARCH_LEN ? (
        t("inbox.searchMinChars", { n: MIN_SEARCH_LEN })
      ) : !hasContacts && copy ? (
        <>
          <div style={{ fontWeight: 600, color: "var(--text-primary)", marginBottom: 6 }}>
            {copy.title}
          </div>
          {copy.description}
        </>
      ) : (
        t("inbox.noneFound")
      )}
    </div>
  );
}

function FilterTab({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      role="tab"
      aria-selected={active}
      className="inline-flex items-center"
      style={{
        height: 32,
        padding: "0 10px",
        background: "transparent",
        color: active ? "var(--brand-400)" : "var(--text-muted)",
        border: "none",
        borderBottom: active ? "2px solid var(--brand-400)" : "2px solid transparent",
        fontSize: 12,
        fontWeight: 500,
        cursor: "pointer",
        whiteSpace: "nowrap",
      }}
    >
      {label}
    </button>
  );
}
