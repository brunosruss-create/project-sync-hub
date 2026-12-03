import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  Plus,
  Search,
  Pencil,
  Archive,
  X,
  Check,
  MoreVertical,
  Trash2,
  Tag,
  AlertTriangle,
  Lightbulb,
  Layers,
} from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState as SharedEmptyState } from "@/components/empty-state";
import { ListPagination } from "@/components/list-pagination";
import { useListPagination } from "@/hooks/use-list-pagination";
import { notify } from "@/lib/notify";
import { supabase } from "@/integrations/supabase/client";
import {
  type Service,
  type ServiceStatus,
  type ServiceKind,
  type PriceDisclosurePolicy,
  type PhotoSendPolicy,
  type ServicePhoto,
  PRESET_COLORS,
  WHATSAPP_IMAGE_MIMES,
  STATUS_COLOR,
  compareServicesForList,
  formatDuration,
  mapServiceRow,
} from "@/features/services/data";
import { useServicePrice } from "@/features/services/use-service-price";
import { CategoriesModal, useServiceCategories } from "@/features/services/categories-modal";
import type { ServiceCategory } from "@/lib/service-categories";
import { serviceMoneyToMinor } from "@/lib/service-currency";

import { ManagerOnly } from "@/components/manager-only";
import { useWorkspaceOwnerId } from "@/hooks/use-workspace-owner";
import { uploadChatMedia } from "@/lib/chat-media";
import { useLocale } from "@/i18n/locale-provider";
import type { MessageKey } from "@/i18n";

const MAX_SERVICE_PHOTOS = 6;

const SERVICE_STATUS_VARIANT: Record<ServiceStatus, "success" | "neutral" | "warning"> = {
  active: "success",
  inactive: "neutral",
  draft: "warning",
};

export const Route = createFileRoute("/_authenticated/services")({
  component: () => (
    <ManagerOnly>
      <ServicesPage />
    </ManagerOnly>
  ),
});

type Editing = { mode: "create" } | { mode: "edit"; service: Service } | null;

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

/**
 * Garante um arquivo que o WhatsApp renderize como imagem. Formatos já
 * suportados (JPG/PNG/WebP) passam sem tocar — preserva transparência do PNG.
 * O resto (AVIF do Instagram, etc.) é redesenhado num canvas e re-exportado
 * como JPEG. Se o browser não decodificar o formato (HEIC no Chrome, p.ex.),
 * lança com mensagem clara em vez de subir algo que falharia no envio.
 */
async function toWhatsappImage(file: File): Promise<File> {
  const mime = (file.type || "").toLowerCase();
  if (WHATSAPP_IMAGE_MIMES.includes(mime)) return file;

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("services.imageReadFail");
  }
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("services.processFail");
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.9),
  );
  if (!blob) throw new Error("services.convertFail");
  const baseName = file.name.replace(/\.[^./\\]+$/, "") || "foto";
  return new File([blob], `${baseName}.jpg`, { type: "image/jpeg" });
}

function ServicesPage() {
  const { t } = useLocale();
  const { workspaceOwnerId } = useWorkspaceOwnerId();
  const [services, setServices] = React.useState<Service[]>([]);

  const [query, setQuery] = React.useState("");
  const [editing, setEditing] = React.useState<Editing>(null);
  const [categories, setCategories] = useServiceCategories(workspaceOwnerId);
  const [categoryFilter, setCategoryFilter] = React.useState<string>("");
  const [categoriesOpen, setCategoriesOpen] = React.useState(false);
  const categoryById = React.useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const serviceCountById = React.useMemo(() => {
    const m = new Map<string, number>();
    for (const s of services)
      if (s.category_id) m.set(s.category_id, (m.get(s.category_id) ?? 0) + 1);
    return m;
  }, [services]);

  // Cmd+K → "Novo serviço"
  React.useEffect(() => {
    const onNew = () => setEditing({ mode: "create" });
    window.addEventListener("zf:new-service", onNew);
    return () => window.removeEventListener("zf:new-service", onNew);
  }, []);

  // Hidrata do supabase. Só quando o workspaceOwnerId está disponível para
  // garantir que filtramos pelos dados do dono certo.
  const [hydrated, setHydrated] = React.useState(false);
  React.useEffect(() => {
    if (!workspaceOwnerId) return;
    let cancelled = false;
    (async () => {
      const { data: svc, error: svcErr } = await supabase
        .from("services")
        .select(
          "id,name,description,price_cents,duration_minutes,buffer_minutes,color,status,kind,created_at,price_disclosure_policy,photo_send_policy,photos,reminder_enabled,category_id",
        )
        .eq("owner_user_id", workspaceOwnerId)
        .order("created_at", { ascending: true });
      if (cancelled) return;
      if (svcErr) {
        console.warn("[services] erro ao ler:", svcErr.message);
        notify.error(t("services.loadFail", { error: svcErr.message }));
      }
      // Substitui SEMPRE pelo que veio do banco (mesmo lista vazia) — assim
      // SEEDs locais não confundem o usuário fingindo que existem serviços.
      setServices((svc ?? []).map((s: any) => mapServiceRow(s)));
      setHydrated(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [workspaceOwnerId]);

  const filtered = React.useMemo(() => {
    const list = services.filter((s) => {
      if (categoryFilter === "__none" && s.category_id) return false;
      if (categoryFilter && categoryFilter !== "__none" && s.category_id !== categoryFilter)
        return false;
      if (query) {
        const q = query.toLowerCase();
        if (!s.name.toLowerCase().includes(q) && !s.description.toLowerCase().includes(q))
          return false;
      }
      return true;
    });
    return [...list].sort(compareServicesForList);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [services, query, hydrated, categoryFilter]);

  const consultationCount = services.filter((s) => s.kind === "consultation").length;
  const procedureCount = services.length - consultationCount;

  const { page, totalPages, pageItems, setPage, total, showPager } = useListPagination(
    filtered,
    query,
  );

  const upsertService = async (draft: Service) => {
    if (!workspaceOwnerId) {
      notify.error(t("services.accountLoading"));
      return;
    }
    const exists = services.some((s) => s.id === draft.id) && isUuid(draft.id);
    const color = draft.color || PRESET_COLORS[services.length % PRESET_COLORS.length];

    const payload: Record<string, unknown> = {
      owner_user_id: workspaceOwnerId,
      name: draft.name,
      description: draft.description,
      price_cents: draft.price_cents,
      duration_minutes: draft.duration_minutes,
      buffer_minutes: draft.buffer_minutes,
      color,
      status: draft.status,
      price_disclosure_policy: draft.price_disclosure_policy,
      photo_send_policy: draft.photo_send_policy,
      photos: draft.photos,
      reminder_enabled: draft.reminder_enabled !== false,
      kind: draft.kind,
      category_id: draft.kind === "service" ? draft.category_id : null,
    };
    const query = exists
      ? supabase
          .from("services")
          .update(payload)
          .eq("id", draft.id)
          .select("id,created_at")
          .single()
      : supabase.from("services").insert(payload).select("id,created_at").single();
    const { data, error } = await query;
    if (error) {
      console.error("[services] falha ao salvar:", error);
      notify.error(t("services.saveFail", { error: error.message }));
      return;
    }
    const finalId = data?.id ?? draft.id;
    const created_at = data?.created_at ? new Date(data.created_at) : draft.created_at;
    setServices((prev) => {
      const without = prev.filter((s) => s.id !== draft.id && s.id !== finalId);
      return [...without, { ...draft, id: finalId, created_at, color }];
    });
    setEditing(null);
    notify.success(exists ? t("services.updated") : t("services.created"));
  };

  const archiveService = async (id: string) => {
    const { error } = await supabase.from("services").update({ status: "inactive" }).eq("id", id);
    if (error) {
      console.error("[services] falha ao arquivar:", error);
      notify.error(t("services.archiveFail", { error: error.message }));
      return;
    }
    setServices((prev) =>
      prev.map((s) => (s.id === id ? { ...s, status: "inactive" as const } : s)),
    );
    notify.success(t("services.archived"));
  };

  const [confirmDelete, setConfirmDelete] = React.useState<Service | null>(null);

  const deleteService = async (id: string) => {
    const { error } = await supabase.from("services").delete().eq("id", id);
    if (error) {
      console.error("[services] falha ao excluir:", error);
      notify.error(t("services.deleteFail", { error: error.message }));
      return;
    }
    setServices((prev) => prev.filter((s) => s.id !== id));
    notify.success(t("services.deleted"));
  };

  return (
    <div className="flex flex-col" style={{ gap: 20 }}>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between" style={{ gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 600, letterSpacing: "-0.015em" }}>
            {t("services.title")}
          </h1>
          <p style={{ marginTop: 2, fontSize: 12, color: "var(--text-muted)" }}>
            {consultationCount > 0
              ? `${t(consultationCount === 1 ? "services.countConsultOne" : "services.countConsultMany", { n: consultationCount })} · ${t(procedureCount === 1 ? "services.countSvcOne" : "services.countSvcMany", { n: procedureCount })}`
              : t(services.length === 1 ? "services.countSvcOne" : "services.countSvcMany", {
                  n: services.length,
                })}
          </p>
        </div>

        <div className="flex flex-wrap items-center" style={{ gap: 8 }}>
          {/* Search */}
          <div className="relative">
            <Search
              size={14}
              style={{
                position: "absolute",
                left: 10,
                top: "50%",
                transform: "translateY(-50%)",
                color: "var(--text-muted)",
              }}
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("services.searchPlaceholder")}
              style={{
                width: 240,
                height: 32,
                padding: "0 10px 0 30px",
                fontSize: 13,
                color: "var(--text-primary)",
                background: "var(--bg-base)",
                border: "1px solid var(--border-strong)",
                borderRadius: "var(--radius-control)",
                outline: "none",
              }}
            />
          </div>

          {categories.length > 0 && (
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label={t("serviceCategories.field")}
              style={{
                height: 32,
                padding: "0 8px",
                fontSize: 13,
                color: "var(--text-primary)",
                background: "var(--bg-base)",
                border: "1px solid var(--border-strong)",
                borderRadius: "var(--radius-control)",
              }}
            >
              <option value="">{t("serviceCategories.filterAll")}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
              <option value="__none">{t("serviceCategories.none")}</option>
            </select>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setCategoriesOpen(true)}
            disabled={!workspaceOwnerId}
          >
            <Layers size={14} />
            {t("serviceCategories.button")}
          </Button>

          <button
            type="button"
            onClick={() => setEditing({ mode: "create" })}
            className="btn-primary"
          >
            <Plus size={14} />
            {t("services.newServiceCta")}
          </button>
        </div>
      </div>

      {/* Grid */}
      {filtered.length === 0 ? (
        query ? (
          <SharedEmptyState
            title={t("services.emptySearch", { query })}
            description={t("services.tryOtherTerm")}
            action={{ label: t("common.clearSearch"), onClick: () => setQuery("") }}
          />
        ) : (
          <SharedEmptyState
            icon={<Tag size={40} style={{ color: "var(--brand-400)" }} aria-hidden />}
            title={t("services.empty")}
            description={t("services.emptyBody")}
            action={{
              label: t("services.newServiceCta"),
              onClick: () => setEditing({ mode: "create" }),
            }}
          />
        )
      ) : (
        <Card style={{ padding: 0 }}>
          <div
            aria-hidden
            style={{
              display: "grid",
              gridTemplateColumns: SERVICE_ROW_COLS,
              alignItems: "center",
              gap: 12,
              padding: "10px 14px",
              borderBottom: "1px solid var(--border)",
              fontSize: 11,
              fontWeight: 500,
              color: "var(--text-muted)",
              textTransform: "uppercase",
              letterSpacing: "0.04em",
            }}
          >
            <span>{t("services.colService")}</span>
            <span>{t("services.colTime")}</span>
            <span>{t("services.colValue")}</span>
            <span>{t("services.colStatus")}</span>
            <span />
          </div>
          {pageItems.map((s, idx) => {
            const prev = pageItems[idx - 1];
            const showGroup = idx === 0 || prev.kind !== s.kind;
            return (
              <React.Fragment key={s.id}>
                {showGroup && <GroupHeader kind={s.kind} />}
                <ServiceRow
                  service={s}
                  categoryName={
                    s.category_id ? (categoryById.get(s.category_id)?.name ?? null) : null
                  }
                  last={idx === pageItems.length - 1}
                  onEdit={() => setEditing({ mode: "edit", service: s })}
                  onArchive={() => archiveService(s.id)}
                  onDelete={() => setConfirmDelete(s)}
                />
              </React.Fragment>
            );
          })}
          {showPager && (
            <ListPagination page={page} totalPages={totalPages} total={total} onPage={setPage} />
          )}
        </Card>
      )}

      {editing && (
        <ServiceModal
          initial={editing.mode === "edit" ? editing.service : null}
          workspaceOwnerId={workspaceOwnerId}
          categories={categories}
          onClose={() => setEditing(null)}
          onSubmit={upsertService}
        />
      )}

      {categoriesOpen && workspaceOwnerId && (
        <CategoriesModal
          ownerId={workspaceOwnerId}
          categories={categories}
          serviceCountById={serviceCountById}
          onChange={setCategories}
          onDeleted={(id) => {
            setServices((prev) =>
              prev.map((s) => (s.category_id === id ? { ...s, category_id: null } : s)),
            );
            if (categoryFilter === id) setCategoryFilter("");
          }}
          onClose={() => setCategoriesOpen(false)}
        />
      )}

      <ConfirmDialog
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (confirmDelete) void deleteService(confirmDelete.id);
        }}
        title={t("services.deleteTitle")}
        description={t("services.deleteConfirm", { name: confirmDelete?.name ?? "" })}
        confirmLabel={t("common.delete")}
        destructive
      />
    </div>
  );
}

const SERVICE_ROW_COLS = "minmax(0, 1fr) 200px 120px 100px 36px";

function GroupHeader({ kind }: { kind: ServiceKind }) {
  const { t } = useLocale();
  return (
    <div
      style={{
        padding: "8px 14px 4px",
        fontSize: 11,
        fontWeight: 600,
        color: "var(--text-muted)",
        textTransform: "uppercase",
        letterSpacing: "0.04em",
        background: "var(--bg-overlay)",
      }}
    >
      {kind === "consultation" ? t("services.consultations") : t("services.title")}
    </div>
  );
}

/* -------------- Service Row -------------- */

function ServiceRow({
  service,
  categoryName,
  last,
  onEdit,
  onArchive,
  onDelete,
}: {
  service: Service;
  categoryName: string | null;
  last: boolean;
  onEdit: () => void;
  onArchive: () => void;
  onDelete: () => void;
}) {
  const { t } = useLocale();
  const { format: formatPrice } = useServicePrice();
  const [menuOpen, setMenuOpen] = React.useState(false);
  const menuRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const duration =
    service.buffer_minutes > 0
      ? `${formatDuration(service.duration_minutes)} ${t("services.bufferSuffix", { n: service.buffer_minutes })}`
      : formatDuration(service.duration_minutes);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onEdit}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onEdit();
        }
      }}
      style={{
        position: "relative",
        padding: "12px 14px",
        display: "grid",
        gridTemplateColumns: SERVICE_ROW_COLS,
        alignItems: "center",
        gap: 12,
        minWidth: 0,
        cursor: "pointer",
        borderBottom: last ? "none" : "1px solid var(--border)",
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.background = "var(--bg-overlay)";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = "transparent";
      }}
    >
      <div className="min-w-0 flex items-center" style={{ gap: 8 }}>
        <div
          className="truncate"
          style={{ fontSize: 14, fontWeight: 600, color: "var(--text-primary)" }}
        >
          {service.name}
        </div>
        {categoryName && (
          <span
            className="truncate"
            style={{
              flexShrink: 1,
              maxWidth: 140,
              fontSize: 11,
              color: "var(--text-muted)",
              border: "1px solid var(--border)",
              padding: "1px 6px",
              borderRadius: "var(--radius-pill)",
            }}
          >
            {categoryName}
          </span>
        )}
        {service.kind === "consultation" && (
          <span
            style={{
              flexShrink: 0,
              fontSize: 10,
              fontWeight: 600,
              letterSpacing: "0.03em",
              textTransform: "uppercase",
              color: "var(--brand-400)",
              background: "color-mix(in oklab, var(--brand-400) 12%, transparent)",
              padding: "2px 6px",
              borderRadius: "var(--radius-pill)",
            }}
          >
            {t("services.kindConsultation")}
          </span>
        )}
        {!service.description && (
          <span
            title={t("services.noDescription")}
            className="inline-flex items-center"
            style={{ color: "var(--warning, #b45309)", flexShrink: 0 }}
          >
            <AlertTriangle size={13} aria-hidden />
          </span>
        )}
      </div>

      <span className="truncate" style={{ fontSize: 12, color: "var(--text-muted)" }}>
        {duration}
      </span>
      <span
        className="truncate"
        style={{
          fontSize: 13,
          fontWeight: 600,
          fontFamily: "var(--font-mono, ui-monospace)",
          color: "var(--text-primary)",
        }}
      >
        {formatPrice(service.price_cents, service.kind)}
      </span>
      <div className="flex items-center" style={{ height: 22 }}>
        <Badge
          variant={SERVICE_STATUS_VARIANT[service.status]}
          style={{ height: 22, padding: "0 8px", lineHeight: "22px" }}
        >
          {service.status === "active"
            ? t("common.active")
            : service.status === "inactive"
              ? t("common.inactive")
              : t("services.statusDraft")}
        </Badge>
      </div>

      <div
        ref={menuRef}
        style={{ position: "relative", justifySelf: "end", flexShrink: 0 }}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label={t("common.actions")}
          className="inline-flex items-center justify-center"
          style={{
            width: 26,
            height: 26,
            borderRadius: "var(--radius-pill)",
            border: "1px solid var(--border)",
            background: menuOpen
              ? "color-mix(in oklab, var(--brand-400) 12%, transparent)"
              : "transparent",
            color: menuOpen ? "var(--brand-400)" : "var(--text-muted)",
            cursor: "pointer",
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.color = "var(--brand-400)";
            e.currentTarget.style.borderColor = "var(--brand-400)";
            e.currentTarget.style.background =
              "color-mix(in oklab, var(--brand-400) 12%, transparent)";
          }}
          onMouseLeave={(e) => {
            if (menuOpen) return;
            e.currentTarget.style.color = "var(--text-muted)";
            e.currentTarget.style.borderColor = "var(--border)";
            e.currentTarget.style.background = "transparent";
          }}
        >
          <MoreVertical size={14} />
        </button>
        {menuOpen && (
          <div
            role="menu"
            style={{
              position: "absolute",
              top: last ? "auto" : "calc(100% + 4px)",
              bottom: last ? "calc(100% + 4px)" : "auto",
              right: 0,
              minWidth: 160,
              background: "var(--bg-surface)",
              border: "1px solid var(--border)",
              borderRadius: "var(--radius-card)",
              boxShadow: "0 12px 32px rgba(0,0,0,0.25)",
              padding: 4,
              zIndex: 20,
            }}
          >
            <MenuItem
              icon={<Pencil size={13} />}
              label={t("common.edit")}
              onClick={() => {
                setMenuOpen(false);
                onEdit();
              }}
            />
            <MenuItem
              icon={<Archive size={13} />}
              label={t("common.archive")}
              onClick={() => {
                setMenuOpen(false);
                onArchive();
              }}
            />
            <MenuItem
              icon={<Trash2 size={13} />}
              label={t("common.delete")}
              destructive
              onClick={() => {
                setMenuOpen(false);
                onDelete();
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

function MenuItem({
  icon,
  label,
  onClick,
  destructive,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  destructive?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="flex items-center w-full"
      style={{
        gap: 8,
        padding: "7px 10px",
        borderRadius: "var(--radius-control)",
        background: "transparent",
        border: "none",
        cursor: "pointer",
        fontSize: 12,
        fontWeight: 500,
        color: destructive ? "var(--danger)" : "var(--text-primary)",
        textAlign: "left",
      }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLButtonElement).style.background = "var(--bg-overlay)";
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLButtonElement).style.background = "transparent";
      }}
    >
      {icon}
      {label}
    </button>
  );
}

/* -------------- Modal -------------- */

function ServiceModal({
  initial,
  workspaceOwnerId,
  categories,
  onClose,
  onSubmit,
}: {
  initial: Service | null;
  workspaceOwnerId: string | null | undefined;
  categories: ServiceCategory[];
  onClose: () => void;
  onSubmit: (s: Service) => void;
}) {
  const { t } = useLocale();
  const { symbol: currencySymbol, toInput: priceToInput } = useServicePrice();
  const [kind, setKind] = React.useState<ServiceKind>(initial?.kind ?? "service");
  const [hasCost, setHasCost] = React.useState(
    initial?.kind === "consultation" ? (initial.price_cents ?? 0) > 0 : true,
  );
  const [name, setName] = React.useState(initial?.name ?? "");
  const [description, setDescription] = React.useState(initial?.description ?? "");
  const [categoryId, setCategoryId] = React.useState<string>(initial?.category_id ?? "");
  const [priceText, setPriceText] = React.useState(() => priceToInput(initial?.price_cents ?? 0));
  // Serviço antigo sem política definida cai no padrão conservador — mesmo
  // default que o servidor aplica ao montar o prompt.
  const [priceDisclosurePolicy, setPriceDisclosurePolicy] = React.useState<PriceDisclosurePolicy>(
    initial?.price_disclosure_policy ?? "on_request",
  );
  const [photoSendPolicy, setPhotoSendPolicy] = React.useState<PhotoSendPolicy>(
    initial?.photo_send_policy ?? "never",
  );
  const [photos, setPhotos] = React.useState<ServicePhoto[]>(initial?.photos ?? []);
  const [uploadingPhoto, setUploadingPhoto] = React.useState(false);
  const [durationValue, setDurationValue] = React.useState(() => {
    const m = initial?.duration_minutes ?? 30;
    return m % 60 === 0 && m >= 60 ? String(m / 60) : String(m);
  });
  const [durationUnit, setDurationUnit] = React.useState<"min" | "h">(() => {
    const m = initial?.duration_minutes ?? 30;
    return m % 60 === 0 && m >= 60 ? "h" : "min";
  });
  const [bufferMinutes, setBufferMinutes] = React.useState(String(initial?.buffer_minutes ?? 0));

  const [status, setStatus] = React.useState<ServiceStatus>(initial?.status ?? "active");
  const [reminderEnabled, setReminderEnabled] = React.useState(initial?.reminder_enabled !== false);

  // Lock scroll
  React.useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const onPriceChange = (v: string) => {
    setPriceText(priceToInput(serviceMoneyToMinor(v)));
  };

  const handleAddPhoto = async (file: File | undefined) => {
    if (!file) return;
    if (!workspaceOwnerId) {
      notify.error(t("services.accountLoading"));
      return;
    }
    if (photos.length >= MAX_SERVICE_PHOTOS) {
      notify.error(t("services.maxPhotos", { n: MAX_SERVICE_PHOTOS }));
      return;
    }
    setUploadingPhoto(true);
    try {
      // O WhatsApp não renderiza AVIF/HEIC como imagem. Em vez de recusar
      // (fotos baixadas do Instagram quase sempre vêm em AVIF), converte pra
      // JPEG na hora — o cliente nem percebe. Formatos que já funcionam
      // (JPG/PNG/WebP) passam intactos, preservando transparência do PNG.
      const usable = await toWhatsappImage(file);
      const { url } = await uploadChatMedia(usable, workspaceOwnerId);
      setPhotos((prev) => [
        ...prev,
        { id: crypto.randomUUID(), url, caption: "", mime: usable.type },
      ]);
    } catch (e) {
      const key =
        e instanceof Error &&
        (e.message === "services.imageReadFail" ||
          e.message === "services.processFail" ||
          e.message === "services.convertFail")
          ? (e.message as MessageKey)
          : null;
      notify.error(key ? t(key) : e instanceof Error ? e.message : t("services.photoFail"));
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRemovePhoto = (id: string) => {
    setPhotos((prev) => prev.filter((p) => p.id !== id));
  };

  const handleChangePhotoCaption = (id: string, caption: string) => {
    setPhotos((prev) => prev.map((p) => (p.id === id ? { ...p, caption } : p)));
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      notify.error(t("services.nameRequired"));
      return;
    }
    const cents = kind === "consultation" && !hasCost ? 0 : serviceMoneyToMinor(priceText);
    const dur = Math.max(1, parseInt(durationValue, 10) || 0);
    const minutes = durationUnit === "h" ? dur * 60 : dur;
    const buffer = Math.max(0, parseInt(bufferMinutes, 10) || 0);
    const isConsulta = kind === "consultation";

    const draft: Service = {
      id: initial?.id ?? `srv-${Date.now()}`,
      name: name.trim(),
      description: description.trim(),
      price_cents: cents,
      duration_minutes: minutes,
      buffer_minutes: buffer,
      color: initial?.color ?? "",
      status,
      kind,
      created_at: initial?.created_at ?? new Date(),
      price_disclosure_policy: isConsulta && !hasCost ? "always" : priceDisclosurePolicy,
      photo_send_policy: isConsulta ? "never" : photoSendPolicy,
      photos,
      reminder_enabled: reminderEnabled,
      category_id: !isConsulta && categoryId ? categoryId : null,
    };
    onSubmit(draft);
  };

  return (
    <Modal
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={
        initial
          ? kind === "consultation"
            ? t("services.editConsult")
            : t("services.editService")
          : kind === "consultation"
            ? t("services.newConsult")
            : t("services.newService")
      }
      description={kind === "consultation" ? t("services.consultHint") : t("services.serviceHint")}
      size="md"
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="service-form">
            <Check size={14} />
            {initial
              ? t("common.save")
              : kind === "consultation"
                ? t("services.createConsult")
                : t("services.createService")}
          </Button>
        </>
      }
    >
      <form id="service-form" onSubmit={submit}>
        <div className="flex flex-col" style={{ gap: 12 }}>
          <ModalField label={t("services.kindLabel")}>
            <div
              className="inline-flex items-center"
              style={{
                gap: 2,
                padding: 2,
                background: "var(--bg-overlay)",
                border: "1px solid var(--border)",
                borderRadius: "var(--radius-pill)",
                width: "fit-content",
              }}
            >
              {[
                { id: "consultation" as const, hint: t("services.consultKindHint") },
                { id: "service" as const, hint: t("services.procedureKindHint") },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setKind(opt.id);
                    if (opt.id === "consultation") {
                      setHasCost(serviceMoneyToMinor(priceText) > 0);
                    } else {
                      setHasCost(true);
                    }
                  }}
                  style={{
                    height: 26,
                    padding: "0 12px",
                    borderRadius: "var(--radius-pill)",
                    fontSize: 12,
                    fontWeight: 500,
                    background: kind === opt.id ? "var(--bg-surface)" : "transparent",
                    color: kind === opt.id ? "var(--text-primary)" : "var(--text-muted)",
                    border: kind === opt.id ? "1px solid var(--border)" : "1px solid transparent",
                  }}
                >
                  {opt.id === "consultation"
                    ? t("services.kindConsultation")
                    : t("services.kindService")}
                </button>
              ))}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
              {kind === "consultation"
                ? t("services.consultFirstStep")
                : t("services.procedureHint")}
            </div>
          </ModalField>

          <ModalField
            label={kind === "consultation" ? t("services.consultName") : t("services.serviceName")}
            required
          >
            <input
              value={name}
              onChange={(e) => setName(e.target.value.slice(0, 100))}
              placeholder={
                kind === "consultation" ? t("services.consultNamePh") : t("services.serviceNamePh")
              }
              style={inputStyle}
              autoFocus
            />
          </ModalField>

          {kind === "service" && (
            <ModalField label={t("serviceCategories.field")}>
              {categories.length > 0 ? (
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  style={inputStyle}
                >
                  <option value="">{t("serviceCategories.none")}</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  {t("serviceCategories.noneYet")}
                </span>
              )}
            </ModalField>
          )}

          <ModalField label={t("services.description")}>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value.slice(0, 500))}
              placeholder={t("services.descriptionHint")}
              rows={3}
              style={{
                ...inputStyle,
                height: "auto",
                resize: "vertical",
                padding: "8px 10px",
                lineHeight: 1.4,
              }}
            />
            <div
              style={{
                marginTop: 6,
                fontSize: 11,
                color: "var(--text-muted)",
                lineHeight: 1.4,
                display: "flex",
                gap: 6,
                alignItems: "flex-start",
              }}
            >
              <Lightbulb size={13} aria-hidden style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{t("services.descriptionAiHint")}</span>
            </div>
          </ModalField>

          {kind === "consultation" && (
            <label
              className="flex items-center"
              style={{ gap: 8, fontSize: 13, color: "var(--text-secondary)" }}
            >
              <input
                type="checkbox"
                checked={hasCost}
                onChange={(e) => setHasCost(e.target.checked)}
              />
              {t("services.hasCost")}
            </label>
          )}

          <div
            style={{
              display: "grid",
              gridTemplateColumns: kind === "consultation" && !hasCost ? "1fr" : "1fr 1fr",
              gap: 12,
            }}
          >
            {(kind === "service" || hasCost) && (
              <ModalField label={t("services.price")}>
                <div className="flex items-center" style={{ ...inputStyle, padding: 0, gap: 0 }}>
                  <span
                    style={{
                      paddingLeft: 10,
                      fontSize: 13,
                      color: "var(--text-muted)",
                    }}
                  >
                    {currencySymbol}
                  </span>
                  <input
                    value={priceText}
                    onChange={(e) => onPriceChange(e.target.value)}
                    inputMode="numeric"
                    style={{
                      flex: 1,
                      height: 34,
                      border: "none",
                      outline: "none",
                      background: "transparent",
                      color: "var(--text-primary)",
                      fontSize: 13,
                      padding: "0 10px",
                      fontFamily: "var(--font-mono, ui-monospace)",
                      textAlign: "right",
                    }}
                  />
                </div>
              </ModalField>
            )}

            <ModalField label={t("services.estimatedTime")}>
              <div className="flex items-center" style={{ gap: 6 }}>
                <input
                  value={durationValue}
                  onChange={(e) => setDurationValue(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  inputMode="numeric"
                  style={{ ...inputStyle, flex: 1, textAlign: "right" }}
                />
                <select
                  value={durationUnit}
                  onChange={(e) => setDurationUnit(e.target.value as "min" | "h")}
                  style={{ ...inputStyle, width: 90 }}
                >
                  <option value="min">{t("services.minutes")}</option>
                  <option value="h">{t("services.hours")}</option>
                </select>
              </div>
            </ModalField>
          </div>

          {(kind === "service" || hasCost) && (
            <ModalField
              label={
                kind === "consultation"
                  ? t("services.priceWhenConsult")
                  : t("services.priceWhenService")
              }
            >
              <select
                value={priceDisclosurePolicy}
                onChange={(e) => setPriceDisclosurePolicy(e.target.value as PriceDisclosurePolicy)}
                style={inputStyle}
              >
                <option value="always">{t("services.priceAlways")}</option>
                <option value="on_request">{t("services.priceOnRequest")}</option>
                <option value="never">{t("services.priceNever")}</option>
              </select>
            </ModalField>
          )}

          <ModalField label={t("services.buffer")}>
            <input
              value={bufferMinutes}
              onChange={(e) => setBufferMinutes(e.target.value.replace(/\D/g, "").slice(0, 3))}
              inputMode="numeric"
              placeholder="0"
              style={{ ...inputStyle, width: 120, textAlign: "right" }}
            />
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
              {t("services.bufferHint")}
            </div>
          </ModalField>

          {kind === "service" && (
            <ModalField label={t("services.photosOptional")}>
              <div
                style={{
                  fontSize: 11,
                  color: "var(--text-muted)",
                  marginBottom: 8,
                  lineHeight: 1.4,
                }}
              >
                {t("services.photosHint")}
              </div>
              {photos.length > 0 && (
                <div className="flex flex-col" style={{ gap: 8, marginBottom: 8 }}>
                  {photos.map((p) => (
                    <div key={p.id} className="flex items-center gap-2">
                      <img
                        src={p.url}
                        alt={p.caption || t("services.photoAlt")}
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: "var(--radius-pill)",
                          objectFit: "cover",
                          border: "1px solid var(--border)",
                          flexShrink: 0,
                        }}
                      />
                      <input
                        value={p.caption}
                        onChange={(e) => handleChangePhotoCaption(p.id, e.target.value)}
                        placeholder={t("services.captionPh")}
                        style={{ ...inputStyle, flex: 1 }}
                        maxLength={60}
                      />
                      <button
                        type="button"
                        onClick={() => handleRemovePhoto(p.id)}
                        title={t("services.removePhoto")}
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: "var(--radius-pill)",
                          border: "1px solid var(--border)",
                          background: "transparent",
                          color: "var(--text-muted)",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {photos.length < MAX_SERVICE_PHOTOS && (
                <label
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    height: 32,
                    padding: "0 12px",
                    borderRadius: "var(--radius-control)",
                    border: "1px solid var(--border)",
                    fontSize: 12,
                    color: "var(--text-primary)",
                    cursor: uploadingPhoto ? "default" : "pointer",
                    opacity: uploadingPhoto ? 0.6 : 1,
                  }}
                >
                  <Plus size={14} />
                  {uploadingPhoto ? t("common.sending") : t("services.addPhoto")}
                  <input
                    type="file"
                    accept="image/*"
                    hidden
                    disabled={uploadingPhoto}
                    onChange={(e) => {
                      void handleAddPhoto(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
              )}
              <div style={{ marginTop: 10 }}>
                <label
                  style={{
                    display: "block",
                    fontSize: 11,
                    color: "var(--text-muted)",
                    marginBottom: 4,
                  }}
                >
                  {t("services.photoWhen")}
                </label>
                <select
                  value={photoSendPolicy}
                  onChange={(e) => setPhotoSendPolicy(e.target.value as PhotoSendPolicy)}
                  style={inputStyle}
                >
                  <option value="never">{t("services.photoNever")}</option>
                  <option value="on_request">{t("services.photoOnRequest")}</option>
                  <option value="proactive">{t("services.photoProactive")}</option>
                </select>
              </div>
            </ModalField>
          )}

          <ModalField label={t("services.reminder")}>
            <label
              className="flex items-center"
              style={{ gap: 8, fontSize: 13, color: "var(--text-secondary)" }}
            >
              <input
                type="checkbox"
                checked={reminderEnabled}
                onChange={(e) => setReminderEnabled(e.target.checked)}
              />
              {t("services.sendReminder")}
            </label>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
              {t("services.reminderHint")}
            </div>
          </ModalField>

          <ModalField label={t("services.status")}>
            <div
              className="inline-flex items-center"
              style={{
                gap: 2,
                padding: 2,
                background: "var(--bg-overlay)",
                border: "1px solid var(--border)",
                borderRadius: "var(--radius-pill)",
                width: "fit-content",
              }}
            >
              {(["active", "inactive", "draft"] as ServiceStatus[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatus(s)}
                  style={{
                    height: 26,
                    padding: "0 12px",
                    borderRadius: "var(--radius-pill)",
                    fontSize: 12,
                    fontWeight: 500,
                    background: status === s ? "var(--bg-surface)" : "transparent",
                    color: status === s ? STATUS_COLOR[s] : "var(--text-muted)",
                    border: status === s ? "1px solid var(--border)" : "1px solid transparent",
                  }}
                >
                  {s === "active"
                    ? t("common.active")
                    : s === "inactive"
                      ? t("common.inactive")
                      : t("services.statusDraft")}
                </button>
              ))}
            </div>
          </ModalField>
        </div>
      </form>
    </Modal>
  );
}

const inputStyle: React.CSSProperties = {
  width: "100%",
  height: 36,
  padding: "0 10px",
  fontSize: 13,
  color: "var(--text-primary)",
  background: "var(--bg-base)",
  border: "1px solid var(--border-strong)",
  borderRadius: "var(--radius-control)",
  outline: "none",
  fontFamily: "inherit",
};

function ModalField({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col" style={{ gap: 4 }}>
      <span
        style={{
          fontSize: 11,
          color: "var(--text-muted)",
          textTransform: "uppercase",
          letterSpacing: "0.05em",
        }}
      >
        {label}
        {required && <span style={{ color: "#EF4444", marginLeft: 3 }}>*</span>}
      </span>
      {children}
    </label>
  );
}
