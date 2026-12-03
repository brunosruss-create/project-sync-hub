import * as React from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { brush } from "@/features/seat-lab/paint-parts";
import { findKeyRegions, paintKeyRegions, type Finish } from "@/features/seat-lab/recolor";
import { generateSeatLabPreview, listSeatLabModels } from "@/lib/seat-lab.functions";
import { UPHOLSTERY_COLORS, UPHOLSTERY_STITCHES, stitchImageUrl } from "@/lib/upholstery-catalog";

/**
 * Laboratório do simulador de bancos — tela de TESTE.
 * A IA devolve o banco com a costura em cores-chave (verde/azul/magenta) e
 * esta tela troca as cores-chave pelas cores exatas da cartela.
 */

export type Img = { mime: "image/jpeg" | "image/png" | "image/webp"; data: string; url: string };

const THREADS: [string, string][] = [
  ["Preta", "#1b1b1b"],
  ["Cinza", "#8a8d90"],
  ["Branca", "#f2f2f2"],
  ["Bege", "#cdbb93"],
  ["Vermelha", "#c0262d"],
  ["Azul", "#2a5bb8"],
  ["Amarela", "#e3b51c"],
  ["Laranja", "#e0701c"],
];

const MAX_SIDE = 1152;

export const hexOf = (code: string) =>
  UPHOLSTERY_COLORS.find((c) => c.code === code)?.hex ?? "#888888";

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Não foi possível abrir a imagem."));
    img.src = src;
  });
}

/** Reduz para caber no limite de envio e devolve JPEG em base64. */
export async function toUpload(src: string): Promise<Img> {
  const img = await loadImage(src);
  const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * k);
  c.height = Math.round(img.naturalHeight * k);
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  const url = c.toDataURL("image/jpeg", 0.86);
  return { mime: "image/jpeg", data: url.split(",")[1] ?? "", url };
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Falha ao ler o arquivo."));
    r.readAsDataURL(file);
  });
}

export const box: React.CSSProperties = {
  background: "var(--bg-elevated, var(--bg-overlay))",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius-card, 12px)",
  padding: 14,
};
export const label: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 600,
  marginBottom: 6,
  display: "block",
};
export const selectStyle: React.CSSProperties = {
  height: 34,
  padding: "0 8px",
  fontSize: 13,
  width: "100%",
  color: "var(--text-primary)",
  background: "var(--bg-base)",
  border: "1px solid var(--border-strong)",
  borderRadius: "var(--radius-control)",
};

export function Swatches({
  items,
  value,
  onPick,
  disabled,
}: {
  items: { key: string; title: string; hex: string }[];
  value: string;
  onPick: (key: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-wrap" style={{ gap: 6, opacity: disabled ? 0.4 : 1 }}>
      {items.map((it) => (
        <button
          key={it.key}
          type="button"
          title={it.title}
          aria-label={it.title}
          disabled={disabled}
          onClick={() => onPick(it.key)}
          style={{
            width: 28,
            height: 28,
            borderRadius: 8,
            background: it.hex,
            border: "2px solid var(--border)",
            outline: value === it.key ? "2px solid var(--brand-400)" : "none",
            outlineOffset: 1,
            cursor: disabled ? "default" : "pointer",
          }}
        />
      ))}
    </div>
  );
}

/** Grão do couro (recorte da cartela), carregado uma vez. */
export function useGrain(): Finish["grain"] {
  const [grain, setGrain] = React.useState<Finish["grain"]>(null);
  React.useEffect(() => {
    let cancelled = false;
    loadImage("/upholstery/grain.png")
      .then((img) => {
        const size = img.naturalWidth;
        const c = document.createElement("canvas");
        c.width = size;
        c.height = size;
        const g = c.getContext("2d")!;
        g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, size, size).data;
        const tile = new Float32Array(size * size);
        for (let i = 0; i < tile.length; i++) tile[i] = 0.7 + (d[i * 4] / 255) * 0.6;
        if (!cancelled) setGrain({ tile, size });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return grain;
}

export function FinishControls({
  gloss,
  onGloss,
  grainOn,
  onGrain,
}: {
  gloss: number;
  onGloss: (v: number) => void;
  grainOn: boolean;
  onGrain: (v: boolean) => void;
}) {
  return (
    <div className="flex flex-col" style={{ gap: 8 }}>
      <label style={{ fontSize: 12 }}>
        <span style={label}>
          Acabamento: {gloss < 34 ? "fosco" : gloss < 67 ? "acetinado" : "brilhante"}
        </span>
        <input
          type="range"
          min={0}
          max={100}
          value={gloss}
          onChange={(e) => onGloss(Number(e.target.value))}
          style={{ width: "100%" }}
        />
      </label>
      <label style={{ fontSize: 12, display: "flex", gap: 6, alignItems: "center" }}>
        <input type="checkbox" checked={grainOn} onChange={(e) => onGrain(e.target.checked)} />
        Textura de couro (grão)
      </label>
    </div>
  );
}

export function AiStitchLab() {
  const grain = useGrain();
  const [gloss, setGloss] = React.useState(25);
  const [grainOn, setGrainOn] = React.useState(true);
  const [stitched, setStitched] = React.useState(true);
  const listFn = useServerFn(listSeatLabModels);
  const genFn = useServerFn(generateSeatLabPreview);
  const [models, setModels] = React.useState<string[]>([]);
  const [model, setModel] = React.useState("");
  const [modelsError, setModelsError] = React.useState("");
  const [seat, setSeat] = React.useState<Img | null>(null);
  const [refImg, setRefImg] = React.useState<Img | null>(null);
  const [stitch, setStitch] = React.useState("");
  const [extra, setExtra] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [raw, setRaw] = React.useState<{ url: string; pixels: ImageData } | null>(null);
  const [seatColor, setSeatColor] = React.useState("CL22");
  const [sideColor, setSideColor] = React.useState("CL04");
  const [sameColor, setSameColor] = React.useState(true);
  const [thread, setThread] = React.useState("#f2f2f2");
  const [showRaw, setShowRaw] = React.useState(false);
  // correção manual: o vendedor apaga a pintura onde pegou plástico
  const exclude = React.useRef<Uint8Array | null>(null);
  const [fixMode, setFixMode] = React.useState<"off" | "erase" | "restore">("off");
  const [fixSize, setFixSize] = React.useState(18);
  const [fixTick, setFixTick] = React.useState(0);
  const fixing = React.useRef(false);

  const fixAt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cv = canvasRef.current;
    if (!cv || !raw || fixMode === "off") return;
    const { width: w, height: h } = raw.pixels;
    if (!exclude.current || exclude.current.length !== w * h)
      exclude.current = new Uint8Array(w * h);
    const r = cv.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * w;
    const y = ((e.clientY - r.top) / r.height) * h;
    brush(exclude.current, w, h, x, y, fixSize * (w / r.width), fixMode === "erase");
    setFixTick((t) => t + 1);
  };
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);

  React.useEffect(() => {
    listFn()
      .then((r) => {
        setModels(r.models);
        setModel(r.models.find((m) => m.includes("flash-image")) ?? r.models[0] ?? "");
        if (r.models.length === 0) setModelsError("A chave do Gemini não tem modelo de imagem.");
      })
      .catch((e: unknown) => setModelsError(e instanceof Error ? e.message : String(e)));
  }, [listFn]);

  const pickFile = async (file: File | undefined, set: (i: Img) => void) => {
    if (!file) return;
    try {
      set(await toUpload(await fileToDataUrl(file)));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const pickStitch = async (code: string) => {
    setStitch(code);
    if (!code) return;
    try {
      setRefImg(await toUpload(stitchImageUrl(code)));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const generate = async () => {
    if (!seat || !refImg || !model) return;
    setBusy(true);
    try {
      const r = await genFn({
        data: {
          model,
          seat: { mime: seat.mime, data: seat.data },
          reference: { mime: refImg.mime, data: refImg.data },
          extra,
        },
      });
      const url = `data:${r.mime};base64,${r.data}`;
      const img = await loadImage(url);
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const g = c.getContext("2d", { willReadFrequently: true })!;
      g.drawImage(img, 0, 0);
      exclude.current = null;
      setRaw({ url, pixels: g.getImageData(0, 0, c.width, c.height) });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  // achar centro, abas e linha é a parte cara: uma vez por imagem gerada
  const regions = React.useMemo(() => (raw ? findKeyRegions(raw.pixels) : null), [raw]);

  React.useEffect(() => {
    const cv = canvasRef.current;
    if (!cv || !raw || !regions) return;
    cv.width = raw.pixels.width;
    cv.height = raw.pixels.height;
    const g = cv.getContext("2d")!;
    if (showRaw) {
      g.putImageData(raw.pixels, 0, 0);
      return;
    }
    const painted = paintKeyRegions(
      raw.pixels,
      regions!,
      hexOf(seatColor),
      hexOf(sameColor ? seatColor : sideColor),
      thread,
      { gloss: gloss / 100, grain: grainOn ? grain : null, stitched },
      exclude.current && exclude.current.length === raw.pixels.data.length / 4
        ? exclude.current
        : null,
    );
    const out = g.createImageData(raw.pixels.width, raw.pixels.height);
    out.data.set(painted);
    g.putImageData(out, 0, 0);
  }, [
    raw,
    regions,
    seatColor,
    sideColor,
    sameColor,
    thread,
    showRaw,
    gloss,
    grainOn,
    grain,
    stitched,
    fixTick,
  ]);

  const colorItems = UPHOLSTERY_COLORS.filter((c) => !c.perforated).map((c) => ({
    key: c.code,
    title: `${c.code} ${c.name}`,
    hex: c.hex,
  }));
  const nameOf = (code: string) => colorItems.find((c) => c.key === code)?.title ?? "";

  return (
    <>
      <p style={{ fontSize: 13, color: "var(--text-muted)", margin: "0 0 16px" }}>
        A IA monta a costura programada no centro do banco; as cores são aplicadas pelo sistema com
        os códigos da cartela. Cada geração tem custo (centavos de dólar).
      </p>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 340px) minmax(0, 1fr)",
          gap: 16,
          alignItems: "start",
        }}
      >
        <div className="flex flex-col" style={{ gap: 12 }}>
          <div style={box}>
            <span style={label}>1. Foto do banco do carro</span>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => void pickFile(e.target.files?.[0], setSeat)}
            />
            {seat && (
              <img
                src={seat.url}
                alt="Banco"
                style={{ marginTop: 8, width: "100%", borderRadius: 8 }}
              />
            )}
          </div>

          <div style={box}>
            <span style={label}>2. Referência da costura</span>
            <select
              value={stitch}
              onChange={(e) => void pickStitch(e.target.value)}
              style={selectStyle}
            >
              <option value="">Escolher da tabela…</option>
              {UPHOLSTERY_STITCHES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code}
                  {s.note ? ` · ${s.note}` : ""}
                </option>
              ))}
            </select>
            <div style={{ fontSize: 12, color: "var(--text-muted)", margin: "8px 0 4px" }}>
              ou envie uma foto da textura:
            </div>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => {
                setStitch("");
                void pickFile(e.target.files?.[0], setRefImg);
              }}
            />
            {refImg && (
              <img
                src={refImg.url}
                alt="Costura"
                style={{ marginTop: 8, width: 140, borderRadius: 8, background: "#fff" }}
              />
            )}
          </div>

          <div style={box}>
            <span style={label}>3. Modelo de imagem</span>
            {modelsError ? (
              <div style={{ fontSize: 12, color: "var(--danger, #c0262d)" }}>{modelsError}</div>
            ) : (
              <select value={model} onChange={(e) => setModel(e.target.value)} style={selectStyle}>
                {models.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            )}
            <span style={{ ...label, marginTop: 10 }}>Instrução extra (opcional)</span>
            <input
              value={extra}
              onChange={(e) => setExtra(e.target.value.slice(0, 400))}
              placeholder="Ex.: faixas na horizontal, gomos maiores"
              style={selectStyle}
            />
            <Button
              type="button"
              onClick={() => void generate()}
              disabled={busy || !seat || !refImg || !model}
              style={{ marginTop: 12, width: "100%" }}
            >
              {busy ? "Gerando… (pode levar 30 s)" : "Gerar prévia"}
            </Button>
          </div>
        </div>

        <div className="flex flex-col" style={{ gap: 12 }}>
          <div style={{ ...box, padding: 0, overflow: "hidden", minHeight: 240 }}>
            {raw ? (
              <canvas
                ref={canvasRef}
                onPointerDown={(e) => {
                  if (fixMode === "off") return;
                  fixing.current = true;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  fixAt(e);
                }}
                onPointerMove={(e) => {
                  if (fixing.current) fixAt(e);
                }}
                onPointerUp={() => {
                  fixing.current = false;
                }}
                onPointerCancel={() => {
                  fixing.current = false;
                }}
                style={{
                  display: "block",
                  width: "100%",
                  height: "auto",
                  touchAction: fixMode === "off" ? "auto" : "none",
                  cursor: fixMode === "off" ? "default" : "crosshair",
                }}
              />
            ) : (
              <div
                style={{
                  padding: 40,
                  textAlign: "center",
                  fontSize: 13,
                  color: "var(--text-muted)",
                }}
              >
                O resultado aparece aqui.
              </div>
            )}
          </div>

          {raw && (
            <div style={{ ...box, display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <span style={label}>Cor do centro do banco · {nameOf(seatColor)}</span>
                <Swatches items={colorItems} value={seatColor} onPick={setSeatColor} />
              </div>
              <label style={{ fontSize: 12, display: "flex", gap: 6, alignItems: "center" }}>
                <input
                  type="checkbox"
                  checked={sameColor}
                  onChange={(e) => setSameColor(e.target.checked)}
                />
                Abas e encosto de cabeça na mesma cor
              </label>
              <div>
                <span style={label}>
                  Abas laterais · {nameOf(sameColor ? seatColor : sideColor)}
                </span>
                <Swatches
                  items={colorItems}
                  value={sameColor ? seatColor : sideColor}
                  onPick={setSideColor}
                  disabled={sameColor}
                />
              </div>
              <div>
                <span style={label}>Cor da linha</span>
                <Swatches
                  items={THREADS.map(([n, h]) => ({ key: h, title: `Linha ${n}`, hex: h }))}
                  value={thread}
                  onPick={setThread}
                />
              </div>
              <div>
                <span style={label}>Corrigir onde a cor pegou plástico</span>
                <div className="flex flex-wrap items-center" style={{ gap: 6 }}>
                  {(
                    [
                      ["off", "Desligado"],
                      ["erase", "Apagar pintura"],
                      ["restore", "Devolver pintura"],
                    ] as const
                  ).map(([k, n]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setFixMode(k)}
                      style={{
                        font: "inherit",
                        fontSize: 12,
                        padding: "6px 10px",
                        borderRadius: 8,
                        cursor: "pointer",
                        color: "inherit",
                        background: "transparent",
                        border: `1px solid ${fixMode === k ? "var(--brand-400)" : "var(--border-strong)"}`,
                      }}
                    >
                      {n}
                    </button>
                  ))}
                  {fixMode !== "off" && (
                    <input
                      type="range"
                      min={4}
                      max={60}
                      value={fixSize}
                      onChange={(e) => setFixSize(Number(e.target.value))}
                      aria-label="Tamanho do pincel"
                    />
                  )}
                </div>
                <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4 }}>
                  Passe o pincel na foto sobre o apoio de braço, console ou porta que não devem
                  mudar.
                </div>
              </div>
              <FinishControls
                gloss={gloss}
                onGloss={setGloss}
                grainOn={grainOn}
                onGrain={setGrainOn}
              />
              <label style={{ fontSize: 12, display: "flex", gap: 6, alignItems: "center" }}>
                <input
                  type="checkbox"
                  checked={stitched}
                  onChange={(e) => setStitched(e.target.checked)}
                />
                Linha em pesponto (pontos separados)
              </label>
              <label style={{ fontSize: 12, display: "flex", gap: 6, alignItems: "center" }}>
                <input
                  type="checkbox"
                  checked={showRaw}
                  onChange={(e) => setShowRaw(e.target.checked)}
                />
                Ver a imagem como a IA devolveu (cores-chave)
              </label>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
