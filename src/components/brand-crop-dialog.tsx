import * as React from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { adminBtn, adminBtnGhost } from "@/routes/_authenticated.super-admin";
import {
  BRAND_CROP_VIEW,
  BRAND_ZOOM_MAX,
  exportBrandCrop,
  fitContainScale,
  initialBrandZoom,
  type BrandCropKind,
} from "@/lib/brand-image-crop";

type Props = {
  open: boolean;
  file: File | null;
  kind: BrandCropKind;
  themeLabel: "claro" | "escuro";
  onCancel: () => void;
  onConfirm: (file: File) => void;
};

export function BrandCropDialog({ open, file, kind, themeLabel, onCancel, onConfirm }: Props) {
  const view = BRAND_CROP_VIEW[kind];
  const [src, setSrc] = React.useState<string | null>(null);
  const [img, setImg] = React.useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = React.useState(1);
  const [pan, setPan] = React.useState({ x: 0, y: 0 });
  const [invert, setInvert] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const drag = React.useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  React.useEffect(() => {
    if (!file) {
      setSrc(null);
      setImg(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setSrc(url);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setInvert(false);
    setImg(null);
    return () => URL.revokeObjectURL(url);
  }, [file, themeLabel]);

  React.useEffect(() => {
    if (!src) return;
    const image = new Image();
    image.onload = () => {
      setImg(image);
      setZoom(
        initialBrandZoom(kind, image.naturalWidth, image.naturalHeight, view.width, view.height),
      );
    };
    image.src = src;
  }, [src, kind, view.width, view.height]);

  const displayScale = img
    ? fitContainScale(img.naturalWidth, img.naturalHeight, view.width, view.height) * zoom
    : 1;

  function onPointerDown(e: React.PointerEvent) {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  }
  function onPointerMove(e: React.PointerEvent) {
    if (!drag.current) return;
    setPan({
      x: drag.current.panX + (e.clientX - drag.current.x),
      y: drag.current.panY + (e.clientY - drag.current.y),
    });
  }
  function onPointerUp() {
    drag.current = null;
  }
  function onWheel(e: React.WheelEvent) {
    e.preventDefault();
    const next = Math.min(BRAND_ZOOM_MAX, Math.max(0.2, zoom * (e.deltaY < 0 ? 1.12 : 0.9)));
    setZoom(next);
  }

  async function confirm() {
    if (!img || !file) return;
    setBusy(true);
    try {
      const blob = await exportBrandCrop(img, kind, zoom, pan.x, pan.y, invert);
      const name = file.name.replace(/\.[^.]+$/, "") + ".png";
      onConfirm(new File([blob], name, { type: "image/png" }));
    } catch (err: any) {
      setBusy(false);
      throw err;
    }
    setBusy(false);
  }

  const frameBg = themeLabel === "escuro" ? "#12141a" : "#f4f5f7";
  const frameBorder = themeLabel === "escuro" ? "#2a2e38" : "#e2e5eb";

  return (
    <Dialog open={open} onOpenChange={(v) => !v && !busy && onCancel()}>
      <DialogContent style={{ maxWidth: 520, width: "calc(100vw - 24px)" }} hideClose={busy}>
        <DialogHeader>
          <DialogTitle>
            {kind === "mark" ? "Enquadrar o Z (quadrado)" : "Enquadrar logo completo"} ({themeLabel})
          </DialogTitle>
          <DialogDescription>
            {kind === "mark"
              ? "Quadro quadrado para menu fechado e favicon. Dê zoom até só o Z aparecer — não use a faixa larga do nome."
              : "Faixa do menu aberto (nome + Z). Para o Z sozinho, use a seção Ícone."}
          </DialogDescription>
        </DialogHeader>
        <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              padding: 16,
              borderRadius: 10,
              background: frameBg,
              border: `1px solid ${frameBorder}`,
            }}
          >
            <div
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onWheel={onWheel}
              style={{
                width: view.width,
                height: view.height,
                overflow: "hidden",
                position: "relative",
                cursor: "grab",
                touchAction: "none",
                borderRadius: kind === "mark" ? 16 : 8,
                boxShadow: "inset 0 0 0 1px rgba(255,255,255,.12)",
                background:
                  themeLabel === "escuro"
                    ? "repeating-conic-gradient(#1a1c24 0% 25%, #12141a 0% 50%) 50% / 12px 12px"
                    : "repeating-conic-gradient(#eceef2 0% 25%, #f4f5f7 0% 50%) 50% / 12px 12px",
              }}
            >
              {img && src && (
                <img
                  src={src}
                  alt=""
                  draggable={false}
                  style={{
                    position: "absolute",
                    left: "50%",
                    top: "50%",
                    width: img.naturalWidth * displayScale,
                    height: img.naturalHeight * displayScale,
                    transform: `translate(calc(-50% + ${pan.x}px), calc(-50% + ${pan.y}px))`,
                    filter: invert ? "invert(1)" : undefined,
                    pointerEvents: "none",
                    userSelect: "none",
                    maxWidth: "none",
                  }}
                />
              )}
            </div>
          </div>
          <label style={{ fontSize: 12, color: "var(--text-muted)", display: "flex", flexDirection: "column", gap: 6 }}>
            Zoom
            <input
              type="range"
              min={0.2}
              max={BRAND_ZOOM_MAX}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
            />
          </label>
          <label style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
            <input type="checkbox" checked={invert} onChange={(e) => setInvert(e.target.checked)} />
            Inverter cores (logo preto vira branco, e o contrário)
          </label>
        </div>
        <DialogFooter>
          <button type="button" style={adminBtnGhost} onClick={onCancel} disabled={busy}>
            Cancelar
          </button>
          <button
            type="button"
            style={adminBtn}
            disabled={!img || busy}
            onClick={() =>
              void confirm().catch((e) => toast.error(e?.message ?? "Falha ao recortar"))
            }
          >
            {busy ? "Gerando…" : "Usar este recorte"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
