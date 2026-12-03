import * as React from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ManagerOnly } from "@/components/manager-only";
import { generateSeatLabPreview, listSeatLabModels } from "@/lib/seat-lab.functions";
import { UPHOLSTERY_COLORS, UPHOLSTERY_STITCHES, stitchImageUrl } from "@/lib/upholstery-catalog";

/**
 * Laboratório do simulador de bancos — tela de TESTE.
 * A IA devolve o banco com a costura em cores-chave (verde/azul/magenta) e
 * esta tela troca as cores-chave pelas cores exatas da cartela.
 */

type Img = { mime: "image/jpeg" | "image/png" | "image/webp"; data: string; url: string };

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

const hexOf = (code: string) => UPHOLSTERY_COLORS.find((c) => c.code === code)?.hex ?? "#888888";

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Não foi possível abrir a imagem."));
    img.src = src;
  });
}

/** Reduz para caber no limite de envio e devolve JPEG em base64. */
async function toUpload(src: string): Promise<Img> {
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

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Falha ao ler o arquivo."));
    r.readAsDataURL(file);
  });
}

const hexRgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

/** Classe da cor-chave pelo matiz: 1 = centro (verde), 2 = abas (azul), 3 = linha (magenta). */
function keyClass(h: number): 0 | 1 | 2 | 3 {
  if (h >= 75 && h <= 165) return 1;
  if (h >= 190 && h <= 262) return 2;
  if (h >= 278 && h <= 340) return 3;
  return 0;
}

function recolor(src: ImageData, seatHex: string, sideHex: string, threadHex: string): ImageData {
  const { width: w, height: h, data: p } = src;
  const out = new ImageData(new Uint8ClampedArray(p), w, h);
  const o = out.data;
  const n = w * h;
  const cls = new Uint8Array(n);
  const val = new Float32Array(n);
  const wgt = new Float32Array(n);
  const sums = [0, 0, 0, 0];
  const counts = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const r = p[i * 4] / 255;
    const g = p[i * 4 + 1] / 255;
    const b = p[i * 4 + 2] / 255;
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    const d = mx - mn;
    if (d < 0.12 || mx < 0.06) continue;
    let hue = 0;
    if (mx === r) hue = ((g - b) / d) % 6;
    else if (mx === g) hue = (b - r) / d + 2;
    else hue = (r - g) / d + 4;
    hue = (hue * 60 + 360) % 360;
    const c = keyClass(hue);
    if (!c) continue;
    const sat = d / mx;
    const a = Math.min(1, Math.max(0, (sat - 0.28) / 0.25));
    if (a <= 0) continue;
    cls[i] = c;
    val[i] = mx;
    wgt[i] = a;
    sums[c] += mx;
    counts[c]++;
  }
  const mean = [1, 2, 3].map((c) => (counts[c] ? sums[c] / counts[c] : 0.5));
  const cols = [hexRgb(seatHex), hexRgb(sideHex), hexRgb(threadHex)];
  for (let i = 0; i < n; i++) {
    const c = cls[i];
    if (!c) continue;
    const col = cols[c - 1];
    const a = wgt[i];
    // sombra/relevo da foto gerada, normalizada pela média da própria região
    let sh = val[i] / (mean[c - 1] + 1e-3);
    sh =
      c === 3 ? Math.min(1.15, 0.7 + 0.3 * sh) : Math.pow(Math.min(2.2, Math.max(0.2, sh)), 0.85);
    for (let j = 0; j < 3; j++) {
      const v = Math.min(1, col[j] * sh) * 255;
      o[i * 4 + j] = o[i * 4 + j] * (1 - a) + v * a;
    }
  }
  return out;
}

const box: React.CSSProperties = {
  background: "var(--bg-elevated, var(--bg-overlay))",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius-card, 12px)",
  padding: 14,
};
const label: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 600,
  marginBottom: 6,
  display: "block",
};
const selectStyle: React.CSSProperties = {
  height: 34,
  padding: "0 8px",
  fontSize: 13,
  width: "100%",
  color: "var(--text-primary)",
  background: "var(--bg-base)",
  border: "1px solid var(--border-strong)",
  borderRadius: "var(--radius-control)",
};

function Swatches({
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

export function SeatLabPage() {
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
      setRaw({ url, pixels: g.getImageData(0, 0, c.width, c.height) });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  React.useEffect(() => {
    const cv = canvasRef.current;
    if (!cv || !raw) return;
    cv.width = raw.pixels.width;
    cv.height = raw.pixels.height;
    const g = cv.getContext("2d")!;
    g.putImageData(
      showRaw
        ? raw.pixels
        : recolor(raw.pixels, hexOf(seatColor), hexOf(sameColor ? seatColor : sideColor), thread),
      0,
      0,
    );
  }, [raw, seatColor, sideColor, sameColor, thread, showRaw]);

  const colorItems = UPHOLSTERY_COLORS.filter((c) => !c.perforated).map((c) => ({
    key: c.code,
    title: `${c.code} ${c.name}`,
    hex: c.hex,
  }));
  const nameOf = (code: string) => colorItems.find((c) => c.key === code)?.title ?? "";

  return (
    <ManagerOnly>
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: 20 }}>
        <h1 style={{ fontSize: 20, fontWeight: 600, margin: 0 }}>
          Laboratório: prévia do banco com IA
        </h1>
        <p style={{ fontSize: 13, color: "var(--text-muted)", margin: "4px 0 16px" }}>
          Tela de teste. A IA monta a costura no banco da foto; as cores são aplicadas pelo sistema
          com os códigos da cartela. Cada geração tem custo (centavos de dólar).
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
                <select
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  style={selectStyle}
                >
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
                  style={{ display: "block", width: "100%", height: "auto" }}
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
      </div>
    </ManagerOnly>
  );
}
