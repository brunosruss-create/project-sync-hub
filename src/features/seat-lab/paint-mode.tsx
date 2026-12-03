import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  brush,
  paintParts,
  prepare,
  selectFromClick,
  tidy,
  type Prepared,
} from "@/features/seat-lab/paint-parts";
import type { Pixels } from "@/features/seat-lab/recolor";
import {
  FinishControls,
  Swatches,
  box,
  fileToDataUrl,
  hexOf,
  label,
  loadImage,
  selectStyle,
  useGrain,
} from "@/features/seat-lab/seat-lab-page";
import { UPHOLSTERY_COLORS } from "@/lib/upholstery-catalog";

/** Modo padrão do laboratório: mantém o desenho original e só troca a cor das partes. */

type Part = { id: number; name: string; color: string; mask: Uint8Array };
type Tool = "wand" | "brush";

const PRESETS = [
  "Centro do banco",
  "Abas laterais",
  "Encosto de cabeça",
  "Forro de porta",
  "Apoio de braço",
  "Painel",
  "Volante",
  "Console",
];
const MAX_SIDE = 1152;

const chip = (on: boolean): React.CSSProperties => ({
  font: "inherit",
  fontSize: 12,
  padding: "6px 10px",
  borderRadius: 8,
  cursor: "pointer",
  color: "inherit",
  background: on ? "color-mix(in oklab, var(--brand-400) 14%, transparent)" : "transparent",
  border: `1px solid ${on ? "var(--brand-400)" : "var(--border-strong)"}`,
});

export function PaintMode() {
  const [photo, setPhoto] = React.useState<{ px: Pixels; img: Prepared } | null>(null);
  const [parts, setParts] = React.useState<Part[]>([]);
  const [activeId, setActiveId] = React.useState<number | null>(null);
  const [tool, setTool] = React.useState<Tool>("wand");
  const [add, setAdd] = React.useState(true);
  const [tolerance, setTolerance] = React.useState(22);
  const [brushSize, setBrushSize] = React.useState(16);
  const [showSel, setShowSel] = React.useState(true);
  const [showOrig, setShowOrig] = React.useState(false);
  const [tick, setTick] = React.useState(0);
  const grain = useGrain();
  const [gloss, setGloss] = React.useState(25);
  const [grainOn, setGrainOn] = React.useState(false);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const undo = React.useRef<{ id: number; mask: Uint8Array }[]>([]);
  const dragging = React.useRef(false);
  const nextId = React.useRef(1);

  const active = parts.find((p) => p.id === activeId) ?? null;

  const openPhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      const img = await loadImage(await fileToDataUrl(file));
      const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * k);
      c.height = Math.round(img.naturalHeight * k);
      const g = c.getContext("2d", { willReadFrequently: true })!;
      g.drawImage(img, 0, 0, c.width, c.height);
      const d = g.getImageData(0, 0, c.width, c.height);
      const px: Pixels = { width: d.width, height: d.height, data: d.data };
      setPhoto({ px, img: prepare(px) });
      setParts([]);
      setActiveId(null);
      undo.current = [];
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const addPart = () => {
    if (!photo) return;
    const id = nextId.current++;
    const used = new Set(parts.map((p) => p.name));
    const name = PRESETS.find((n) => !used.has(n)) ?? `Parte ${id}`;
    setParts((prev) => [
      ...prev,
      { id, name, color: "CL22", mask: new Uint8Array(photo.px.width * photo.px.height) },
    ]);
    setActiveId(id);
  };

  const patch = (id: number, change: Partial<Part>) =>
    setParts((prev) => prev.map((p) => (p.id === id ? { ...p, ...change } : p)));

  const remember = (p: Part) => {
    undo.current.push({ id: p.id, mask: p.mask.slice() });
    if (undo.current.length > 12) undo.current.shift();
  };

  const undoLast = () => {
    const last = undo.current.pop();
    if (!last) return;
    patch(last.id, { mask: last.mask });
  };

  const toImage = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cv = canvasRef.current!;
    const r = cv.getBoundingClientRect();
    return {
      x: Math.round(((e.clientX - r.left) / r.width) * cv.width),
      y: Math.round(((e.clientY - r.top) / r.height) * cv.height),
    };
  };

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!photo) return;
    if (!active) {
      toast.error("Crie ou escolha uma parte antes de selecionar na foto.");
      return;
    }
    const { x, y } = toImage(e);
    const { width: w, height: h } = photo.px;
    remember(active);
    if (tool === "wand") {
      const sel = tidy(selectFromClick(photo.img, x, y, tolerance), w, h);
      const mask = active.mask.slice();
      for (let i = 0; i < mask.length; i++) {
        if (sel[i]) mask[i] = add ? 1 : 0;
      }
      patch(active.id, { mask });
      return;
    }
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    brush(active.mask, w, h, x, y, brushSize, add);
    setTick((t) => t + 1);
  };

  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragging.current || !photo || !active) return;
    const { x, y } = toImage(e);
    brush(active.mask, photo.px.width, photo.px.height, x, y, brushSize, add);
    setTick((t) => t + 1);
  };

  const onUp = () => {
    dragging.current = false;
  };

  React.useEffect(() => {
    const cv = canvasRef.current;
    if (!cv || !photo) return;
    const { px, img } = photo;
    if (cv.width !== px.width) cv.width = px.width;
    if (cv.height !== px.height) cv.height = px.height;
    const g = cv.getContext("2d")!;
    const out = g.createImageData(px.width, px.height);
    out.data.set(
      showOrig
        ? px.data
        : paintParts(
            px,
            img,
            parts.map((p) => ({
              mask: p.mask,
              hex: p.color ? hexOf(p.color) : null,
              grain: grainOn,
            })),
            showSel && active ? active.mask : null,
            { gloss: gloss / 100, grain },
          ),
    );
    g.putImageData(out, 0, 0);
  }, [photo, parts, active, showSel, showOrig, tick, gloss, grainOn, grain]);

  const colorItems = UPHOLSTERY_COLORS.filter((c) => !c.perforated).map((c) => ({
    key: c.code,
    title: `${c.code} ${c.name}`,
    hex: c.hex,
  }));

  return (
    <>
      <p style={{ fontSize: 13, color: "var(--text-muted)", margin: "0 0 16px" }}>
        O desenho original é mantido: nada é redesenhado, só a cor muda nas partes que você
        selecionar. Sem IA e sem custo por imagem.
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
            <span style={label}>1. Foto do interior</span>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => void openPhoto(e.target.files?.[0])}
            />
          </div>

          <div style={box}>
            <span style={label}>2. Partes</span>
            <div className="flex flex-col" style={{ gap: 6 }}>
              {parts.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center"
                  style={{
                    gap: 6,
                    padding: 6,
                    borderRadius: 8,
                    border: `1px solid ${p.id === activeId ? "var(--brand-400)" : "var(--border)"}`,
                  }}
                >
                  <button
                    type="button"
                    aria-label={`Selecionar ${p.name}`}
                    onClick={() => setActiveId(p.id)}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 6,
                      flexShrink: 0,
                      cursor: "pointer",
                      border: "1px solid var(--border-strong)",
                      background: p.color ? hexOf(p.color) : "transparent",
                    }}
                  />
                  <input
                    value={p.name}
                    list="seat-lab-part-names"
                    onFocus={() => setActiveId(p.id)}
                    onChange={(e) => patch(p.id, { name: e.target.value.slice(0, 40) })}
                    style={{ ...selectStyle, height: 28 }}
                  />
                  <button
                    type="button"
                    aria-label={`Excluir ${p.name}`}
                    onClick={() => {
                      setParts((prev) => prev.filter((x) => x.id !== p.id));
                      if (activeId === p.id) setActiveId(null);
                    }}
                    style={{ color: "var(--text-muted)", cursor: "pointer", padding: "0 4px" }}
                  >
                    ×
                  </button>
                </div>
              ))}
              <datalist id="seat-lab-part-names">
                {PRESETS.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
              <Button type="button" variant="outline" size="sm" onClick={addPart} disabled={!photo}>
                + Nova parte
              </Button>
            </div>
          </div>

          {active && (
            <div style={{ ...box, display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <span style={label}>3. Selecionar “{active.name}” na foto</span>
                <div className="flex flex-wrap" style={{ gap: 6 }}>
                  <button
                    type="button"
                    style={chip(tool === "wand")}
                    onClick={() => setTool("wand")}
                  >
                    Clique na peça
                  </button>
                  <button
                    type="button"
                    style={chip(tool === "brush")}
                    onClick={() => setTool("brush")}
                  >
                    Pincel
                  </button>
                  <span style={{ width: 8 }} />
                  <button type="button" style={chip(add)} onClick={() => setAdd(true)}>
                    Somar
                  </button>
                  <button type="button" style={chip(!add)} onClick={() => setAdd(false)}>
                    Tirar
                  </button>
                </div>
              </div>
              {tool === "wand" ? (
                <label style={{ fontSize: 12 }}>
                  Alcance do clique: {tolerance}
                  <input
                    type="range"
                    min={3}
                    max={70}
                    value={tolerance}
                    onChange={(e) => setTolerance(Number(e.target.value))}
                    style={{ width: "100%" }}
                  />
                  <span style={{ color: "var(--text-muted)" }}>
                    Pegou demais? Desfaça, diminua o alcance e clique de novo.
                  </span>
                </label>
              ) : (
                <label style={{ fontSize: 12 }}>
                  Tamanho do pincel: {brushSize}
                  <input
                    type="range"
                    min={4}
                    max={60}
                    value={brushSize}
                    onChange={(e) => setBrushSize(Number(e.target.value))}
                    style={{ width: "100%" }}
                  />
                </label>
              )}
              <div className="flex" style={{ gap: 6 }}>
                <Button type="button" variant="outline" size="sm" onClick={undoLast}>
                  Desfazer
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    remember(active);
                    patch(active.id, { mask: new Uint8Array(active.mask.length) });
                  }}
                >
                  Limpar seleção
                </Button>
              </div>
              <div>
                <span style={label}>
                  4. Cor · {colorItems.find((c) => c.key === active.color)?.title ?? "Original"}
                </span>
                <Swatches
                  items={colorItems}
                  value={active.color}
                  onPick={(code) => patch(active.id, { color: code })}
                />
                <button
                  type="button"
                  style={{ ...chip(!active.color), marginTop: 8 }}
                  onClick={() => patch(active.id, { color: "" })}
                >
                  Manter cor original
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-col" style={{ gap: 12 }}>
          <div style={{ ...box, padding: 0, overflow: "hidden", minHeight: 240 }}>
            {photo ? (
              <canvas
                ref={canvasRef}
                onPointerDown={onDown}
                onPointerMove={onMove}
                onPointerUp={onUp}
                onPointerCancel={onUp}
                style={{
                  display: "block",
                  width: "100%",
                  height: "auto",
                  cursor: "crosshair",
                  touchAction: "none",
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
                Envie uma foto do interior para começar.
              </div>
            )}
          </div>
          {photo && (
            <div style={box}>
              <FinishControls
                gloss={gloss}
                onGloss={setGloss}
                grainOn={grainOn}
                onGrain={setGrainOn}
              />
              <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 6 }}>
                Ligue o grão só para peças que na foto são de plástico liso; couro já tem textura.
              </div>
            </div>
          )}
          {photo && (
            <div className="flex flex-wrap" style={{ gap: 16, fontSize: 12 }}>
              <label className="flex items-center" style={{ gap: 6 }}>
                <input
                  type="checkbox"
                  checked={showSel}
                  onChange={(e) => setShowSel(e.target.checked)}
                />
                Destacar a parte que estou selecionando
              </label>
              <label className="flex items-center" style={{ gap: 6 }}>
                <input
                  type="checkbox"
                  checked={showOrig}
                  onChange={(e) => setShowOrig(e.target.checked)}
                />
                Ver foto original
              </label>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
