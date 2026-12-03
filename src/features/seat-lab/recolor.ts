/**
 * Troca as cores-chave que a IA devolve pelas cores da cartela.
 *
 * A IA pinta o centro do banco de verde, as abas de azul e a linha de magenta.
 * Na prática o azul vem escuro (marinho), a linha vem fina e misturada com o
 * verde, e há brilhos sem cor no meio do couro — então nada de faixa fixa de
 * matiz: as regiões são montadas por vizinhança (fechamento + crescimento) e
 * só depois pintadas, com a sombra da própria imagem.
 */

export type Pixels = { width: number; height: number; data: Uint8ClampedArray };

const hexRgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

/** Acabamento do couro: brilho 0 (fosco) a 1 (brilhante) e grão opcional. */
export type Finish = {
  gloss: number;
  /** Mosaico de grão (valores em torno de 1) e o lado dele em pixels. */
  grain?: { tile: Float32Array; size: number } | null;
  /** Desenha a linha como pesponto (pontos separados) em vez de risco contínuo. */
  stitched?: boolean;
};

/**
 * Cor final de um pixel: `q` é a luz daquele ponto em relação à média da peça.
 * Sombra multiplica a cor; luz CLAREIA em direção ao branco (não multiplica),
 * senão bege vira dourado. Couro fosco = pouco contraste e pouco reflexo.
 */
export function tone(col: number[], q: number, gloss: number, grain: number, out: number[]) {
  const g = Math.min(1, Math.max(0, gloss));
  let s = Math.pow(Math.min(3, Math.max(0.12, q)), 0.4 + 0.5 * g) * grain;
  if (s <= 1) {
    s = Math.max(0.2, s);
    for (let j = 0; j < 3; j++) out[j] = col[j] * s;
  } else {
    const lift = Math.min(0.85, (s - 1) * (0.22 + 0.6 * g));
    for (let j = 0; j < 3; j++) out[j] = col[j] + (1 - col[j]) * lift;
  }
}

export function grainAt(f: Finish, x: number, y: number): number {
  const gr = f.grain;
  if (!gr) return 1;
  return gr.tile[(y % gr.size) * gr.size + (x % gr.size)];
}

/** Dilatação/erosão quadrada de raio r (separável, por contagem). */
function morph(src: Uint8Array, w: number, h: number, r: number, dilate: boolean): Uint8Array {
  const pass = (inp: Uint8Array, horizontal: boolean) => {
    const out = new Uint8Array(w * h);
    const len = horizontal ? w : h;
    const lines = horizontal ? h : w;
    const pre = new Int32Array(len + 1);
    for (let l = 0; l < lines; l++) {
      for (let k = 0; k < len; k++) {
        pre[k + 1] = pre[k] + inp[horizontal ? l * w + k : k * w + l];
      }
      for (let k = 0; k < len; k++) {
        const a = Math.max(0, k - r);
        const b = Math.min(len - 1, k + r);
        const cnt = pre[b + 1] - pre[a];
        out[horizontal ? l * w + k : k * w + l] = dilate
          ? cnt > 0
            ? 1
            : 0
          : cnt === b - a + 1
            ? 1
            : 0;
      }
    }
    return out;
  };
  return pass(pass(src, true), false);
}

const close = (m: Uint8Array, w: number, h: number, r: number) =>
  morph(morph(m, w, h, r, true), w, h, r, false);

/** Cresce a partir das sementes por pixels permitidos (4 vizinhos). */
function grow(seeds: Uint8Array, allowed: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let top = 0;
  for (let i = 0; i < w * h; i++) {
    if (seeds[i] && allowed[i]) {
      out[i] = 1;
      stack[top++] = i;
    }
  }
  while (top > 0) {
    const i = stack[--top];
    const x = i % w;
    const push = (j: number) => {
      if (!out[j] && allowed[j]) {
        out[j] = 1;
        stack[top++] = j;
      }
    };
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (i >= w) push(i - w);
    if (i < w * (h - 1)) push(i + w);
  }
  return out;
}

/** Fecha buracos pequenos (brilhos, costuras) que não tocam a borda da imagem. */
function fillSmallHoles(
  mask: Uint8Array,
  blocked: Uint8Array,
  w: number,
  h: number,
  maxArea: number,
) {
  const seen = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  const comp: number[] = [];
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || mask[s] || blocked[s]) continue;
    let top = 0;
    let touchesBorder = false;
    comp.length = 0;
    stack[top++] = s;
    seen[s] = 1;
    while (top > 0) {
      const i = stack[--top];
      if (comp.length <= maxArea) comp.push(i);
      const x = i % w;
      const y = (i / w) | 0;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touchesBorder = true;
      const push = (j: number) => {
        if (!seen[j] && !mask[j] && !blocked[j]) {
          seen[j] = 1;
          stack[top++] = j;
        }
      };
      if (x > 0) push(i - 1);
      if (x < w - 1) push(i + 1);
      if (y > 0) push(i - w);
      if (y < h - 1) push(i + w);
    }
    if (!touchesBorder && comp.length <= maxArea) for (const i of comp) mask[i] = 1;
  }
}

function soften(mask: Uint8Array, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      let c = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          s += mask[yy * w + xx];
          c++;
        }
      }
      out[y * w + x] = s / c;
    }
  }
  return out;
}

export type KeyRegions = {
  center: Float32Array;
  side: Float32Array;
  thread: Float32Array;
  lum: Float32Array;
  meanCenter: number;
  meanSide: number;
};

/** Parte cara: acha centro, abas e linha. Roda uma vez por imagem gerada. */
export function findKeyRegions(src: Pixels): KeyRegions {
  const { width: w, height: h, data: p } = src;
  const n = w * h;
  const lum = new Float32Array(n);
  const thread = new Float32Array(n);
  const G = new Uint8Array(n);
  const GM = new Uint8Array(n);
  const bSeed = new Uint8Array(n);
  const bGrow = new Uint8Array(n);
  const ratio = new Float32Array(n);
  const blue = new Float32Array(n);
  const red = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = p[i * 4] / 255;
    const g = p[i * 4 + 1] / 255;
    const b = p[i * 4 + 2] / 255;
    const mx = Math.max(r, g, b);
    lum[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    if (mx < 0.04) continue;
    const gn = (g - Math.max(r, b)) / mx;
    const mn = (Math.min(r, b) - g) / mx;
    const bn = (b - Math.max(r, g)) / mx;
    if (gn > 0.12) G[i] = 1;
    if (gn > 0.12 || mn > 0.08) GM[i] = 1;
    // razão magenta/verde: sobe na linha mesmo quando ela vem fina e misturada
    ratio[i] = Math.min(r, b) / (g + 0.02);
    blue[i] = bn;
    red[i] = (r - g) / mx;
  }
  const r = Math.max(3, Math.round(w / 170));
  // centro = verde + linha, fechado (a linha e os brilhos ficam dentro)
  const C = close(GM, w, h, r);
  // tira ruído: só componentes grandes de verde contam
  const Ccore = grow(morph(G, w, h, r, false), C, w, h);
  // abas: azul que encosta no centro, crescendo por azul mais fraco (sombra)
  const near = morph(Ccore, w, h, r * 3, true);
  // as abas e o encosto de cabeça ficam perto do centro; plástico escuro longe não entra
  const reach = morph(Ccore, w, h, Math.round(w * 0.22), true);
  // O azul das abas varia de geração para geração (vivo ou marinho). Mede-se o
  // azul típico colado no centro e exige-se algo parecido: plástico escuro com
  // leve tom azulado fica de fora.
  const hist = new Uint32Array(101);
  let cntBlue = 0;
  for (let i = 0; i < n; i++) {
    if (near[i] && !Ccore[i] && blue[i] > 0.14) {
      hist[Math.min(100, Math.round(blue[i] * 100))]++;
      cntBlue++;
    }
  }
  let typical = 0.3;
  let accBlue = 0;
  for (let v = 0; v <= 100; v++) {
    accBlue += hist[v];
    if (accBlue >= cntBlue * 0.5) {
      typical = v / 100;
      break;
    }
  }
  const seedMin = Math.max(0.2, typical * 0.8);
  const growMin = Math.max(0.09, typical * 0.55);
  for (let i = 0; i < n; i++) {
    if (blue[i] > seedMin) bSeed[i] = 1;
    if (blue[i] > growMin) bGrow[i] = 1;
  }
  const seeds = new Uint8Array(n);
  const allowed = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    // semente: azul forte em qualquer ponto do alcance (pega encosto de cabeça solto)
    seeds[i] = bSeed[i] && (near[i] || reach[i]) && !Ccore[i] ? 1 : 0;
    allowed[i] = bGrow[i] && !Ccore[i] && reach[i] ? 1 : 0;
  }
  let S = close(grow(seeds, allowed, w, h), w, h, r);
  for (let i = 0; i < n; i++) if (Ccore[i]) S[i] = 0;
  // frestas escuras entre centro e abas (vinco, costura, sombra) entram como aba:
  // a sombra da foto mantém o vinco escuro, mas sem deixar a cor antiga à mostra
  const U = new Uint8Array(n);
  for (let i = 0; i < n; i++) U[i] = Ccore[i] || S[i] ? 1 : 0;
  const closedU = close(U, w, h, r * 2);
  for (let i = 0; i < n; i++) if (closedU[i] && !Ccore[i]) S[i] = 1;
  fillSmallHoles(S, Ccore, w, h, Math.round(n * 0.006));
  S = S.slice();

  let sc = 0;
  let nc = 0;
  let ss = 0;
  let ns = 0;
  for (let i = 0; i < n; i++) {
    if (Ccore[i] && G[i]) {
      sc += lum[i];
      nc++;
    } else if (S[i]) {
      ss += lum[i];
      ns++;
    }
  }
  const center = soften(Ccore, w, h);
  // linha = pixel do centro bem mais "magenta" que a média do verde em volta
  const R = r * 3;
  const sum = new Float64Array((w + 1) * (h + 1));
  const cnt = new Int32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const j = (y + 1) * (w + 1) + x + 1;
      const v = Ccore[i] ? 1 : 0;
      sum[j] = sum[j - 1] + sum[j - w - 1] - sum[j - w - 2] + (v ? ratio[i] : 0);
      cnt[j] = cnt[j - 1] + cnt[j - w - 1] - cnt[j - w - 2] + v;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!Ccore[i]) continue;
      const x0 = Math.max(0, x - R);
      const x1 = Math.min(w, x + R + 1);
      const y0 = Math.max(0, y - R);
      const y1 = Math.min(h, y + R + 1);
      const a = y1 * (w + 1) + x1;
      const b = y0 * (w + 1) + x1;
      const c = y1 * (w + 1) + x0;
      const d = y0 * (w + 1) + x0;
      const m =
        (sum[a] - sum[b] - sum[c] + sum[d]) / Math.max(1, cnt[a] - cnt[b] - cnt[c] + cnt[d]);
      thread[i] = Math.min(1, Math.max(0, (ratio[i] - m - 0.1) / 0.3));
    }
  }
  // pesponto nas abas e nas emendas: magenta sobre azul = vermelho bem acima do verde
  for (let i = 0; i < n; i++) {
    if (S[i] && !Ccore[i]) thread[i] = Math.min(1, Math.max(0, (red[i] - 0.12) / 0.3));
  }
  return {
    center,
    side: soften(S, w, h),
    thread,
    lum,
    meanCenter: nc ? sc / nc : 0.4,
    meanSide: ns ? ss / ns : 0.3,
  };
}

/** Parte barata: pinta as regiões. Roda a cada troca de cor. */
export function paintKeyRegions(
  src: Pixels,
  k: KeyRegions,
  seatHex: string,
  sideHex: string,
  threadHex: string,
  finish: Finish = { gloss: 0.35 },
  /** Pixels que o vendedor mandou NÃO pintar (plástico pego por engano). */
  exclude: Uint8Array | null = null,
): Uint8ClampedArray {
  const p = src.data;
  const w = src.width;
  const o = new Uint8ClampedArray(p);
  const seat = hexRgb(seatHex);
  const side = hexRgb(sideHex);
  const th = hexRgb(threadHex);
  const n = w * src.height;
  const a = [0, 0, 0];
  const b = [0, 0, 0];
  const stitched = finish.stitched !== false;
  const period = Math.max(5, Math.round(w / 150));
  for (let i = 0; i < n; i++) {
    const aC = k.center[i];
    const aS = Math.min(k.side[i], 1 - aC);
    if (aC <= 0 && aS <= 0) continue;
    if (exclude && exclude[i]) continue;
    const x = i % w;
    const y = (i / w) | 0;
    let t = k.thread[i];
    // pesponto: pontos de ~5 px com um respiro entre eles, em qualquer direção de linha
    if (stitched && t > 0) {
      const ph = (((x + 0.45 * y) % period) + period) % period;
      const ph2 = (((x - 0.45 * y) % period) + period) % period;
      if (ph > period * 0.7 && ph2 > period * 0.3) t *= 0.12;
    }
    const gr = grainAt(finish, x, y);
    tone(seat, k.lum[i] / (k.meanCenter + 1e-3), finish.gloss, gr, a);
    tone(side, k.lum[i] / (k.meanSide + 1e-3), finish.gloss, gr, b);
    const keep = 1 - aC - aS;
    for (let j = 0; j < 3; j++) {
      const base = a[j] * (1 - t) + th[j] * 0.95 * t;
      const sideBase = b[j] * (1 - t) + th[j] * 0.95 * t;
      o[i * 4 + j] = p[i * 4 + j] * keep + (base * aC + sideBase * aS) * 255;
    }
  }
  return o;
}
