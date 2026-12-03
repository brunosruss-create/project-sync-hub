/**
 * Catálogo da ficha de tapeçaria — módulo puro (UI, servidor e PDF).
 *
 * Cores e costuras são DADOS, nunca texto gerado: o que o vendedor escolhe
 * aqui é o código que a produção usa (CL22, PCOM5…). A cartela e a tabela de
 * costuras são as da Grancouro (IT. 90.02, rev. 11/2025). O hex foi medido na
 * arte da cartela (mediana de cada amostra) — serve para a tela; o que vale
 * é o código.
 */

export type UpholsteryMaterial = "couro" | "vinil";

export type UpholsteryColor = {
  code: string;
  name: string;
  hex: string;
  supplier: string;
  /** Cor que só existe na versão furada (perfurada). */
  perforated?: boolean;
};

export const UPHOLSTERY_COLORS: UpholsteryColor[] = [
  { code: "CL01", name: "Grafite", hex: "#5b5b5b", supplier: "Grancouro" },
  { code: "CL02", name: "Bege", hex: "#b0aca1", supplier: "Grancouro" },
  { code: "CL04", name: "Preto", hex: "#443f46", supplier: "Grancouro" },
  { code: "CL05", name: "Cinza Escuro", hex: "#676968", supplier: "Grancouro" },
  { code: "CL07", name: "Cinza 7", hex: "#858585", supplier: "Grancouro" },
  { code: "CL95", name: "Cinza Claro", hex: "#999999", supplier: "Grancouro" },
  { code: "CL17", name: "Vermelho", hex: "#9f4b57", supplier: "Grancouro" },
  { code: "CL22", name: "Caramelo", hex: "#b5a487", supplier: "Grancouro" },
  { code: "CL23", name: "Terracota", hex: "#826761", supplier: "Grancouro" },
  { code: "CL26", name: "Telha", hex: "#7a5342", supplier: "Grancouro" },
  { code: "CL38", name: "Marron Café", hex: "#514545", supplier: "Grancouro" },
  { code: "CL40", name: "Areia", hex: "#ebded5", supplier: "Grancouro" },
  { code: "CL41", name: "Gelo", hex: "#a7a7a7", supplier: "Grancouro" },
  { code: "CL42", name: "Bege Ivory", hex: "#ada288", supplier: "Grancouro" },
  { code: "CL43", name: "Ice", hex: "#8a938e", supplier: "Grancouro" },
  {
    code: "CL15",
    name: "Carnal Vermelho (furado)",
    hex: "#46444d",
    supplier: "Grancouro",
    perforated: true,
  },
];

export type UpholsteryStitch = { code: string; note: string };

/** Tabela de costuras personalizadas do centro (miolo) do banco. */
export const UPHOLSTERY_STITCHES: UpholsteryStitch[] = [
  { code: "PCOM1", note: "" },
  { code: "PCOM2", note: "" },
  { code: "PCOM3", note: "" },
  { code: "PCOM4", note: "" },
  { code: "PCOM5", note: "Original Up" },
  { code: "PCOM6", note: "Original Onix 2018" },
  { code: "PCOM7", note: "Original Saveiro 2019" },
  { code: "PCOM8", note: "Original Cactus" },
  { code: "PCOM9", note: "" },
  { code: "PCOM10", note: "" },
  { code: "PCOM11", note: "" },
  { code: "PCOM12", note: "" },
  { code: "PCOM13", note: "" },
  { code: "PCOM14", note: "" },
  { code: "PCOM15", note: "" },
  { code: "PCOM16", note: "" },
  { code: "PCOM17", note: "Tecico Corolla" },
  { code: "PCOM18", note: "" },
  { code: "PCOM19", note: "" },
  { code: "PCOM20", note: "" },
  { code: "PCOM21", note: "" },
  { code: "PCOM22", note: "" },
  { code: "PCOM24", note: "" },
  { code: "PCOM25", note: "" },
  { code: "PCOM26", note: "" },
  { code: "PCOM27", note: "" },
  { code: "PCOM28", note: "" },
  { code: "PCOM29", note: "" },
  { code: "PCOM30", note: "" },
  { code: "PCOM31", note: "" },
  { code: "PCOM32", note: "" },
  { code: "PCOM33", note: "" },
  { code: "PCOM34", note: "" },
  { code: "PCOM35", note: "" },
  { code: "PCOM36", note: "" },
  { code: "PCOM37", note: "" },
  { code: "PCOM38", note: "" },
  { code: "PCOM39", note: "" },
  { code: "PCOM40", note: "" },
  { code: "PCOM41", note: "" },
  { code: "PLOS1", note: "" },
  { code: "PLOS2", note: "" },
  { code: "PLOS3", note: "Original Toro" },
  { code: "PLOS4", note: "" },
  { code: "PLOS5", note: "" },
  { code: "PLOS6", note: "" },
  { code: "PLOS7", note: "" },
  { code: "PLOS8", note: "" },
  { code: "PLOS9", note: "" },
  { code: "PLOS10", note: "" },
  { code: "PLOS11", note: "" },
  { code: "PLOS12", note: "" },
  { code: "PLOS13", note: "" },
  { code: "PLOS14", note: "" },
  { code: "PRET1", note: "Orig. Cinquecento" },
  { code: "PRET2", note: "" },
  { code: "PRET3", note: "Original Argo" },
  { code: "PRET4", note: "Original Jimny" },
  { code: "PRET5", note: "" },
  { code: "PRET6", note: "Original Grancouro" },
  { code: "PRET7", note: "Original Grancouro" },
  { code: "PRET8", note: "Original Strada" },
  { code: "PRET9", note: "Original 208" },
  { code: "PRET10", note: "Original Strada" },
  { code: "PRET11", note: "" },
  { code: "PRET12", note: "" },
  { code: "PSSP1", note: "" },
  { code: "PSSP2", note: "Original Tiguan" },
  { code: "PSSP3", note: "Original Polo/Virtus" },
  { code: "PSSP4", note: "Original Jimny Sport" },
  { code: "PSSP5", note: "Original Grancouro" },
  { code: "PSSP6", note: "Original Jetta" },
  { code: "PSSP7", note: "Original Polo Gts" },
  { code: "PSSP8", note: "" },
  { code: "PSSP9", note: "" },
  { code: "PSSP10", note: "" },
  { code: "PSSP11", note: "Original Cronos" },
  { code: "PSSP12", note: "Sheik" },
  { code: "PSSP13", note: "" },
  { code: "PSSP14", note: "" },
  { code: "PSSP15", note: "" },
  { code: "PSSP16", note: "" },
  { code: "PSSP17", note: "" },
  { code: "PSSP18", note: "Original Fastback" },
  { code: "PSSP19", note: "" },
  { code: "PSSP20", note: "" },
  { code: "PSSP21", note: "" },
  { code: "PSSP22", note: "" },
  { code: "PSSP23", note: "" },
  { code: "PSSP24", note: "" },
  { code: "PSSP25", note: "" },
  { code: "PSSP26", note: "" },
  { code: "PSSP27", note: "" },
  { code: "PSSP28", note: "" },
  { code: "PSSP29", note: "" },
  { code: "PSSP30", note: "" },
  { code: "PSSP31", note: "" },
  { code: "PSSP32", note: "" },
  { code: "PSSP33", note: "" },
  { code: "PSSP34", note: "" },
  { code: "PSSP35", note: "" },
  { code: "PSSP36", note: "" },
  { code: "PSSP37", note: "" },
  { code: "PSSP38", note: "" },
  { code: "PSSP40", note: "" },
  { code: "PSSP41", note: "" },
];

export function stitchImageUrl(code: string): string {
  return `/upholstery/stitches/${code}.png`;
}

const COLOR_BY_CODE = new Map(UPHOLSTERY_COLORS.map((c) => [c.code, c]));
const STITCH_CODES = new Set(UPHOLSTERY_STITCHES.map((s) => s.code));

export function findColor(code: string | null | undefined): UpholsteryColor | null {
  return (code && COLOR_BY_CODE.get(code)) || null;
}

export function colorLabel(code: string | null | undefined): string {
  const c = findColor(code);
  return c ? `${c.code} ${c.name}` : "";
}

export type UpholsteryLogo = "none" | "embroidered" | "stamped";

export type UpholsterySpec = {
  kind: "upholstery";
  vehicle: { brand: string; model: string; year: string };
  material: UpholsteryMaterial | "";
  /** Cor dos bancos (o banco inteiro, salvo abas diferentes). */
  seat_color: string;
  /** Cor das abas laterais ("bananas"); vazio = igual ao banco. */
  side_color: string;
  /** Cor da linha — vale para o banco todo. */
  thread_color: string;
  /** Costura personalizada do centro; vazio = costura padrão. */
  stitch: string;
  logo: UpholsteryLogo;
  /** Extras opcionais; vazio = não faz parte do pedido. */
  doors: string;
  armrest: string;
  dashboard: string;
  notes: string;
};

export type OrderSpec = UpholsterySpec;
export type SpecKind = "none" | "upholstery";

export function parseSpecKind(raw: unknown): SpecKind {
  return raw === "upholstery" ? "upholstery" : "none";
}

export function emptyUpholsterySpec(): UpholsterySpec {
  return {
    kind: "upholstery",
    vehicle: { brand: "", model: "", year: "" },
    material: "",
    seat_color: "",
    side_color: "",
    thread_color: "",
    stitch: "",
    logo: "none",
    doors: "",
    armrest: "",
    dashboard: "",
    notes: "",
  };
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const color = (v: unknown) => (typeof v === "string" && COLOR_BY_CODE.has(v) ? v : "");

/**
 * Normaliza o que veio do cliente/banco: só passa código que existe no
 * catálogo. Devolve null quando a ficha está vazia (nada a registrar).
 */
export function parseOrderSpec(raw: unknown): OrderSpec | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (o.kind !== "upholstery") return null;
  const v = (o.vehicle && typeof o.vehicle === "object" ? o.vehicle : {}) as Record<
    string,
    unknown
  >;
  const spec: UpholsterySpec = {
    kind: "upholstery",
    vehicle: { brand: str(v.brand, 40), model: str(v.model, 60), year: str(v.year, 12) },
    material: o.material === "couro" || o.material === "vinil" ? o.material : "",
    seat_color: color(o.seat_color),
    side_color: color(o.side_color),
    thread_color: str(o.thread_color, 40),
    stitch: typeof o.stitch === "string" && STITCH_CODES.has(o.stitch) ? o.stitch : "",
    logo: o.logo === "embroidered" || o.logo === "stamped" ? o.logo : "none",
    doors: color(o.doors),
    armrest: color(o.armrest),
    dashboard: color(o.dashboard),
    notes: str(o.notes, 600),
  };
  if (spec.side_color === spec.seat_color) spec.side_color = "";
  return isSpecEmpty(spec) ? null : spec;
}

export function isSpecEmpty(s: UpholsterySpec): boolean {
  return (
    !s.vehicle.brand &&
    !s.vehicle.model &&
    !s.vehicle.year &&
    !s.material &&
    !s.seat_color &&
    !s.side_color &&
    !s.thread_color &&
    !s.stitch &&
    s.logo === "none" &&
    !s.doors &&
    !s.armrest &&
    !s.dashboard &&
    !s.notes
  );
}

type Loc = "pt" | "en" | "es";

const L: Record<Loc, Record<string, string>> = {
  pt: {
    title: "Ficha do pedido",
    vehicle: "Veículo",
    material: "Material",
    couro: "Couro",
    vinil: "Vinil",
    seat: "Cor dos bancos",
    side: "Abas laterais",
    thread: "Cor da linha",
    stitch: "Costura do centro",
    stitchCustom: "personalizada",
    logo: "Logo",
    embroidered: "Bordado",
    stamped: "Timbrado",
    doors: "Laterais de porta",
    armrest: "Apoio de braço",
    dashboard: "Painel",
    notes: "Detalhes",
  },
  en: {
    title: "Order sheet",
    vehicle: "Vehicle",
    material: "Material",
    couro: "Leather",
    vinil: "Vinyl",
    seat: "Seat color",
    side: "Side bolsters",
    thread: "Thread color",
    stitch: "Center stitching",
    stitchCustom: "custom",
    logo: "Logo",
    embroidered: "Embroidered",
    stamped: "Embossed",
    doors: "Door panels",
    armrest: "Armrest",
    dashboard: "Dashboard",
    notes: "Details",
  },
  es: {
    title: "Ficha del pedido",
    vehicle: "Vehículo",
    material: "Material",
    couro: "Cuero",
    vinil: "Vinilo",
    seat: "Color de los asientos",
    side: "Laterales del asiento",
    thread: "Color del hilo",
    stitch: "Costura del centro",
    stitchCustom: "personalizada",
    logo: "Logo",
    embroidered: "Bordado",
    stamped: "Estampado",
    doors: "Paneles de puerta",
    armrest: "Apoyabrazos",
    dashboard: "Tablero",
    notes: "Detalles",
  },
};

export function specTitle(locale: string): string {
  return (L[locale as Loc] ?? L.pt).title;
}

/** Linhas [rótulo, valor] da ficha — a mesma lista vai para a tela e para o PDF. */
export function specLines(spec: OrderSpec | null, locale: string = "pt"): [string, string][] {
  if (!spec) return [];
  const l = L[locale as Loc] ?? L.pt;
  const out: [string, string][] = [];
  const vehicle = [spec.vehicle.brand, spec.vehicle.model, spec.vehicle.year]
    .filter(Boolean)
    .join(" ");
  if (vehicle) out.push([l.vehicle, vehicle]);
  if (spec.material) out.push([l.material, l[spec.material]]);
  if (spec.seat_color) out.push([l.seat, colorLabel(spec.seat_color)]);
  if (spec.side_color) out.push([l.side, colorLabel(spec.side_color)]);
  if (spec.thread_color) out.push([l.thread, spec.thread_color]);
  if (spec.stitch) {
    const note = UPHOLSTERY_STITCHES.find((s) => s.code === spec.stitch)?.note;
    out.push([l.stitch, `${spec.stitch} (${l.stitchCustom})${note ? ` — ${note}` : ""}`]);
  }
  if (spec.logo !== "none") out.push([l.logo, l[spec.logo]]);
  if (spec.doors) out.push([l.doors, colorLabel(spec.doors)]);
  if (spec.armrest) out.push([l.armrest, colorLabel(spec.armrest)]);
  if (spec.dashboard) out.push([l.dashboard, colorLabel(spec.dashboard)]);
  if (spec.notes) out.push([l.notes, spec.notes]);
  return out;
}

/** Prefixo do item que a ficha acrescenta ao escolher costura personalizada. */
export const STITCH_ITEM_PREFIX = "Costura personalizada";

export function stitchItemName(code: string): string {
  return `${STITCH_ITEM_PREFIX} no centro (${code})`;
}
