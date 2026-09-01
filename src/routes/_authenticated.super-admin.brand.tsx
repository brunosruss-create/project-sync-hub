import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  getPlatformBrand,
  beginPlatformBrandUpload,
  finishPlatformBrandUpload,
  clearPlatformBrandAsset,
  type BrandAssetKind,
} from "@/lib/platform-brand.functions";
import { adminCard, adminBtn, adminBtnGhost } from "./_authenticated.super-admin";
import { BrandLockup } from "@/components/brand-mark";
import { BrandCropDialog } from "@/components/brand-crop-dialog";
import type { BrandCropKind } from "@/lib/brand-image-crop";
import { useTheme } from "@/hooks/use-theme";

export const Route = createFileRoute("/_authenticated/super-admin/brand")({
  component: SuperAdminBrandPage,
});

type CropSession = {
  kind: Extract<BrandAssetKind, "logo" | "logo_dark" | "mark" | "mark_dark">;
  file: File;
};

function cropKindOf(kind: CropSession["kind"]): BrandCropKind {
  return kind.startsWith("mark") ? "mark" : "logo";
}

function SuperAdminBrandPage() {
  const getFn = useServerFn(getPlatformBrand);
  const beginFn = useServerFn(beginPlatformBrandUpload);
  const finishFn = useServerFn(finishPlatformBrandUpload);
  const clearFn = useServerFn(clearPlatformBrandAsset);
  const qc = useQueryClient();
  const { theme } = useTheme();
  const q = useQuery({ queryKey: ["platform-brand"], queryFn: () => getFn() });
  const [crop, setCrop] = React.useState<CropSession | null>(null);

  const upload = useMutation({
    mutationFn: async (p: { kind: BrandAssetKind; file: File }) => {
      if (p.file.size > 2_000_000) {
        throw new Error("Arquivo acima de 2 MB. Comprima ou envie SVG.");
      }
      const meta = await beginFn({
        data: {
          kind: p.kind,
          filename: p.file.name,
          mime: p.file.type || undefined,
          size: p.file.size,
        },
      });
      const put = await supabase.storage
        .from("platform-brand")
        .uploadToSignedUrl(meta.path, meta.token, p.file, {
          contentType: meta.contentType,
        });
      if (put.error) {
        const res = await fetch(meta.signedUrl, {
          method: "PUT",
          headers: { "Content-Type": meta.contentType, "x-upsert": "true" },
          body: p.file,
        });
        if (!res.ok) {
          throw new Error(put.error.message || `Upload recusado (${res.status}).`);
        }
      }
      return finishFn({ data: { kind: p.kind, path: meta.path } });
    },
    onSuccess: () => {
      toast.success("Arquivo salvo. Recarregue as outras abas para ver.");
      qc.invalidateQueries({ queryKey: ["platform-brand"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha no upload."),
  });

  const clear = useMutation({
    mutationFn: (kind: BrandAssetKind) => clearFn({ data: { kind } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["platform-brand"] });
      toast.success("Removido.");
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha."),
  });

  const brand = q.data;

  function pickImage(kind: CropSession["kind"], file: File) {
    setCrop({ kind, file });
  }

  return (
    <div className="flex flex-col" style={{ gap: 16, maxWidth: 640 }}>
      <div>
        <h2 style={{ fontSize: 20, fontWeight: 600 }}>Marca</h2>
        <p style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 4 }}>
          Recorte com zoom antes de salvar. Se mandar só o logo branco do tema escuro, o claro
          inverte sozinho (preto no fundo claro). Só envie a versão clara se for um arquivo
          diferente.
        </p>
      </div>

      <div style={adminCard}>
        <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 10 }}>
          Prévia no app (tema atual: {theme === "dark" ? "escuro" : "claro"})
        </div>
        <div className="flex flex-col" style={{ gap: 10 }}>
          <PreviewBar label="Claro" bg="#f4f5f7" border="#e2e5eb" forceTheme="light" />
          <PreviewBar label="Escuro" bg="#12141a" border="#2a2e38" forceTheme="dark" />
        </div>
      </div>

      <Slot
        title="Logo — tema claro"
        hint="Lockup (Z + nome) para fundo claro. Recorte em faixa. O Z sozinho fica na seção Ícone."
        current={brand?.logoUrl}
        accept="image/png,image/jpeg,image/webp,image/svg+xml,.png,.jpg,.svg,.webp"
        busy={upload.isPending}
        onFile={(f) => pickImage("logo", f)}
        onClear={() => clear.mutate("logo")}
      />
      <Slot
        title="Logo — tema escuro"
        hint="Mesmo lockup para fundo escuro. Se o arquivo for preto, marque “Inverter cores” no editor."
        current={brand?.logoDarkUrl}
        accept="image/png,image/jpeg,image/webp,image/svg+xml,.png,.jpg,.svg,.webp"
        busy={upload.isPending}
        onFile={(f) => pickImage("logo_dark", f)}
        onClear={() => clear.mutate("logo_dark")}
      />
      <Slot
        title="Ícone — tema claro"
        hint="Quadrado: menu fechado e favicon da aba. Pode ser o mesmo PNG do logo — dê zoom no Z."
        current={brand?.markUrl}
        accept="image/png,image/jpeg,image/webp,image/svg+xml,.png,.jpg,.svg,.webp"
        busy={upload.isPending}
        onFile={(f) => pickImage("mark", f)}
        onClear={() => clear.mutate("mark")}
      />
      <Slot
        title="Ícone — tema escuro"
        hint="Mesmo Z no tema escuro (favicon e menu fechado). Inverta cores se o original for preto."
        current={brand?.markDarkUrl}
        accept="image/png,image/jpeg,image/webp,image/svg+xml,.png,.jpg,.svg,.webp"
        busy={upload.isPending}
        onFile={(f) => pickImage("mark_dark", f)}
        onClear={() => clear.mutate("mark_dark")}
      />
      <Slot
        title="Fonte (opcional)"
        hint="Só precisa se o logo for só o ícone e o nome “chatzen” for texto. .woff2 de preferência."
        current={brand?.fontUrl}
        accept=".woff2,.woff,.ttf,.otf,font/woff2,font/ttf"
        busy={upload.isPending}
        onFile={(f) => upload.mutate({ kind: "font", file: f })}
        onClear={() => clear.mutate("font")}
      />

      <BrandCropDialog
        open={!!crop}
        file={crop?.file ?? null}
        kind={crop ? cropKindOf(crop.kind) : "logo"}
        themeLabel={crop?.kind.endsWith("dark") ? "escuro" : "claro"}
        onCancel={() => setCrop(null)}
        onConfirm={(file) => {
          if (!crop) return;
          const kind = crop.kind;
          setCrop(null);
          upload.mutate({ kind, file });
        }}
      />
    </div>
  );
}

function PreviewBar({
  label,
  bg,
  border,
  forceTheme,
}: {
  label: string;
  bg: string;
  border: string;
  forceTheme: "light" | "dark";
}) {
  return (
    <div
      className="flex items-center"
      style={{
        gap: 12,
        padding: "10px 12px",
        borderRadius: 8,
        border: `1px solid ${border}`,
        background: bg,
        color: forceTheme === "dark" ? "#f4f5f7" : "#12141a",
      }}
    >
      <span style={{ fontSize: 11, width: 48, flexShrink: 0, opacity: 0.55 }}>{label}</span>
      <BrandLockup markSize={28} wordHeight={18} forceTheme={forceTheme} />
    </div>
  );
}

function Slot({
  title,
  hint,
  current,
  accept,
  busy,
  onFile,
  onClear,
}: {
  title: string;
  hint: string;
  current: string | null | undefined;
  accept: string;
  busy: boolean;
  onFile: (f: File) => void;
  onClear: () => void;
}) {
  const id = React.useId();
  return (
    <div style={adminCard}>
      <div style={{ fontSize: 14, fontWeight: 600 }}>{title}</div>
      <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>{hint}</p>
      {current && (
        <div style={{ marginTop: 10, fontSize: 11, color: "var(--text-muted)", wordBreak: "break-all" }}>
          {current.split("?")[0]}
        </div>
      )}
      <div className="flex flex-wrap items-center" style={{ gap: 8, marginTop: 12 }}>
        <label
          htmlFor={id}
          style={{ ...adminBtn, opacity: busy ? 0.6 : 1, display: "inline-flex", alignItems: "center" }}
        >
          {busy ? "Enviando…" : "Escolher arquivo"}
        </label>
        <input
          id={id}
          type="file"
          accept={accept}
          hidden
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) onFile(f);
          }}
        />
        {current && (
          <button type="button" style={adminBtnGhost} onClick={onClear} disabled={busy}>
            Remover
          </button>
        )}
      </div>
    </div>
  );
}
