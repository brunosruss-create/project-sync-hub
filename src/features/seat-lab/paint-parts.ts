/**
 * "Pintar partes": o desenho original da foto é mantido e só a cor muda.
 * Seleção por clique (crescimento de região) + pincel; pintura com a cor da
 * cartela preservando sombra e brilho da própria foto. Tudo no navegador.
 */
import type { Pixels } from "@/features/seat-lab/recolor";

export type PartMask = Uint8Array;

export type Prepared = {
  width: number;
  height: number;
  /** RGB suavizado (0..1), usado na seleção. */
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
  lum: Float32Array;
};

const hexRgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

/** Suaviza a foto uma vez (reduz ruído e grão do couro na seleção). */
export function prepare(src: Pixels): Prepared {
  const { width: w, height: h, data: p } = src;
  const n = w * h;
  const out = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const acc = [0, 0, 0];
      let c = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          const k = (yy * w + xx) * 4;
          acc[0] += p[k];
          acc[1] += p[k + 1];
          acc[2] += p[k + 2];
          c++;
        }
      }
      const i = y * w + x;
      for (let j = 0; j < 3; j++) out[j][i] = acc[j] / c / 255;
    }
  }
  const lum = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    lum[i] = (0.299 * p[i * 4] + 0.587 * p[i * 4 + 1] + 0.114 * p[i * 4 + 2]) / 255;
  }
  return { width: w, height: h, r: out[0], g: out[1], b: out[2], lum };
}

/**
 * Seleciona a peça a partir de um clique: cresce enquanto o vizinho for
 * parecido (não atravessa borda forte) e a cor não fugir muito da do clique.
 * `tolerance` vai de 1 a 100.
 */
export function selectFromClick(img: Prepared, x: number, y: number, tolerance: number): PartMask {
  const { width: w, height: h, r, g, b } = img;
  const n = w * h;
  const out = new Uint8Array(n);
  if (x < 0 || y < 0 || x >= w || y >= h) return out;
  const t = Math.min(100, Math.max(1, tolerance)) / 100;
  const local = 0.012 + t * 0.07;
  const global = 0.06 + t * 0.55;
  // cor do clique: média 5x5
  let sr = 0;
  let sg = 0;
  let sb = 0;
  let c = 0;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const xx = x + dx;
      const yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const i = yy * w + xx;
      sr += r[i];
      sg += g[i];
      sb += b[i];
      c++;
    }
  }
  sr /= c;
  sg /= c;
  sb /= c;
  const sl = (sr + sg + sb) / 3;
  const stack = new Int32Array(n);
  let top = 0;
  const start = y * w + x;
  out[start] = 1;
  stack[top++] = start;
  while (top > 0) {
    const i = stack[--top];
    const px = i % w;
    const visit = (j: number) => {
      if (out[j]) return;
      // degrau entre vizinhos: borda da peça
      const step = Math.abs(r[j] - r[i]) + Math.abs(g[j] - g[i]) + Math.abs(b[j] - b[i]);
      if (step > local) return;
      // distância à cor do clique: a sombra (claro/escuro) pesa menos que o tom
      const l = (r[j] + g[j] + b[j]) / 3;
      const dl = (l - sl) * 0.45;
      const dr = r[j] - l - (sr - sl);
      const db = b[j] - l - (sb - sl);
      if (Math.sqrt(dl * dl + dr * dr * 4 + db * db * 4) > global) return;
      out[j] = 1;
      stack[top++] = j;
    };
    if (px > 0) visit(i - 1);
    if (px < w - 1) visit(i + 1);
    if (i >= w) visit(i - w);
    if (i < n - w) visit(i + w);
  }
  return out;
}

/** Fecha furinhos da seleção (costura, grão, brilho pequeno). */
export function tidy(mask: PartMask, w: number, h: number, radius = 2): PartMask {
  const pass = (inp: Uint8Array, dilate: boolean) => {
    const tmp = new Uint8Array(w * h);
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let any = 0;
        let all = 1;
        for (let d = -radius; d <= radius; d++) {
          const xx = Math.min(w - 1, Math.max(0, x + d));
          const v = inp[y * w + xx];
          any |= v;
          all &= v;
        }
        tmp[y * w + x] = dilate ? any : all;
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let any = 0;
        let all = 1;
        for (let d = -radius; d <= radius; d++) {
          const yy = Math.min(h - 1, Math.max(0, y + d));
          const v = tmp[yy * w + x];
          any |= v;
          all &= v;
        }
        out[y * w + x] = dilate ? any : all;
      }
    }
    return out;
  };
  const closed = pass(pass(mask, true), false);
  // maioria 7x7: tira o serrilhado da borda
  const R = 3;
  const out = new Uint8Array(w * h);
  const pre = new Int32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const j = (y + 1) * (w + 1) + x + 1;
      pre[j] = pre[j - 1] + pre[j - w - 1] - pre[j - w - 2] + closed[y * w + x];
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - R);
      const x1 = Math.min(w, x + R + 1);
      const y0 = Math.max(0, y - R);
      const y1 = Math.min(h, y + R + 1);
      const s =
        pre[y1 * (w + 1) + x1] -
        pre[y0 * (w + 1) + x1] -
        pre[y1 * (w + 1) + x0] +
        pre[y0 * (w + 1) + x0];
      out[y * w + x] = s * 2 >= (x1 - x0) * (y1 - y0) ? 1 : 0;
    }
  }
  return out;
}

/** Pincel: soma ou tira um círculo da seleção. */
export function brush(
  mask: PartMask,
  w: number,
  h: number,
  cx: number,
  cy: number,
  radius: number,
  add: boolean,
) {
  const r2 = radius * radius;
  const y0 = Math.max(0, Math.floor(cy - radius));
  const y1 = Math.min(h - 1, Math.ceil(cy + radius));
  const x0 = Math.max(0, Math.floor(cx - radius));
  const x1 = Math.min(w - 1, Math.ceil(cx + radius));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r2) mask[y * w + x] = add ? 1 : 0;
    }
  }
}

export type PaintedPart = { mask: PartMask; hex: string | null };

/**
 * Pinta as partes na ordem da lista (a de baixo ganha onde houver sobreposição).
 * `highlight` tinge uma parte de ciano para o vendedor ver a seleção.
 */
export function paintParts(
  src: Pixels,
  img: Prepared,
  parts: PaintedPart[],
  highlight: PartMask | null,
): Uint8ClampedArray {
  const { width: w, height: h, data: p } = src;
  const n = w * h;
  const o = new Uint8ClampedArray(p);
  for (const part of parts) {
    if (!part.hex) continue;
    const m = part.mask;
    // sombra normalizada pela mediana da própria peça
    const hist = new Uint32Array(256);
    let cnt = 0;
    for (let i = 0; i < n; i++) {
      if (m[i]) {
        hist[Math.min(255, Math.round(img.lum[i] * 255))]++;
        cnt++;
      }
    }
    if (!cnt) continue;
    let acc = 0;
    let med = 0.3;
    let p95 = 0.9;
    let gotMed = false;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (!gotMed && acc >= cnt * 0.5) {
        med = v / 255;
        gotMed = true;
      }
      if (acc >= cnt * 0.95) {
        p95 = v / 255;
        break;
      }
    }
    const col = hexRgb(part.hex);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!m[i]) continue;
        // borda suave: média 3x3 da máscara
        let a = 0;
        let c = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= w) continue;
            a += m[yy * w + xx];
            c++;
          }
        }
        a /= c;
        const l = img.lum[i];
        const sh = Math.pow(Math.min(2.3, Math.max(0.22, l / (med + 0.02))), 0.78);
        const sp = Math.max(0, l - p95) * 0.8;
        for (let j = 0; j < 3; j++) {
          const v = Math.min(1, col[j] * sh + sp) * 255;
          o[i * 4 + j] = p[i * 4 + j] * (1 - a) + v * a;
        }
      }
    }
  }
  if (highlight) {
    for (let i = 0; i < n; i++) {
      if (!highlight[i]) continue;
      o[i * 4] = o[i * 4] * 0.55;
      o[i * 4 + 1] = o[i * 4 + 1] * 0.55 + 255 * 0.45 * 0.85;
      o[i * 4 + 2] = o[i * 4 + 2] * 0.55 + 255 * 0.45;
    }
  }
  return o;
}
