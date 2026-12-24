// 猜猜顏色：純色彩數學 + 遮色區判定 + 計分（不碰 DOM，瀏覽器與出題腳本共用同一份）。
// 出題腳本（scripts/build-colors.mjs）與畫面都呼叫 regionMask，確保「審題時看到的遮色區」＝「玩家看到的」。

const clamp01 = (v) => Math.max(0, Math.min(1, v));

export function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex == null ? '' : hex));
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}
export function rgbToHex(rgb) {
  return rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
}

// h: 0..360、s/v: 0..1 → [r,g,b] 0..255
export function hsvToRgb(h, s, v) {
  const f = (n) => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * (v - v * s * clamp01(Math.min(k, 4 - k))));
  };
  return [f(5), f(3), f(1)];
}

const LIN = Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
const labF = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (t * 24389 / 27 + 16) / 116);

// sRGB → CIELAB（D65）。
export function rgbToLab(r, g, b) {
  const R = LIN[r], G = LIN[g], B = LIN[b];
  const x = labF((0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047);
  const y = labF(0.2126729 * R + 0.7151522 * G + 0.072175 * B);
  const z = labF((0.0193339 * R + 0.119192 * G + 0.9503041 * B) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

const DEG = 180 / Math.PI;
export const hueOf = (a, b) => { const h = Math.atan2(b, a) * DEG; return h < 0 ? h + 360 : h; };
export const hueGap = (x, y) => { const d = Math.abs(x - y) % 360; return d > 180 ? 360 - d : d; };

// CIEDE2000 色差（Sharma et al. 2005）。
export function ciede2000([L1, a1, b1], [L2, a2, b2]) {
  const p7 = (c) => { const c7 = c ** 7; return Math.sqrt(c7 / (c7 + 25 ** 7)); };
  const G = 0.5 * (1 - p7((Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2));
  const A1 = a1 * (1 + G), A2 = a2 * (1 + G);
  const C1 = Math.hypot(A1, b1), C2 = Math.hypot(A2, b2);
  const h1 = C1 ? hueOf(A1, b1) : 0, h2 = C2 ? hueOf(A2, b2) : 0;
  let dh = 0;
  if (C1 * C2) { dh = h2 - h1; if (dh > 180) dh -= 360; else if (dh < -180) dh += 360; }
  const dL = L2 - L1, dC = C2 - C1, dH = 2 * Math.sqrt(C1 * C2) * Math.sin(dh / 2 / DEG);
  const L = (L1 + L2) / 2, C = (C1 + C2) / 2;
  let h = h1 + h2;
  if (C1 * C2) h = Math.abs(h1 - h2) <= 180 ? h / 2 : (h < 360 ? h + 360 : h - 360) / 2;
  const cos = (d) => Math.cos(d / DEG);
  const T = 1 - 0.17 * cos(h - 30) + 0.24 * cos(2 * h) + 0.32 * cos(3 * h + 6) - 0.2 * cos(4 * h - 63);
  const SL = 1 + 0.015 * (L - 50) ** 2 / Math.sqrt(20 + (L - 50) ** 2);
  const SC = 1 + 0.045 * C, SH = 1 + 0.015 * C * T;
  const RT = -2 * p7(C) * Math.sin(60 * Math.exp(-(((h - 275) / 25) ** 2)) / DEG);
  const l = dL / SL, c = dC / SC, e = dH / SH;
  return Math.sqrt(Math.max(0, l * l + c * c + e * e + RT * c * e));
}

// 單題得分 0..100（整數）：色差 0 → 100，色差 = SCORE_MID → 50，S 形遞減。
export const SCORE_MID = 25.25;
export const SCORE_POW = 1.55;
export function colorScore(answerHex, guessHex) {
  const a = hexToRgb(answerHex), g = hexToRgb(guessHex);
  if (!a || !g) return 0;
  const dE = ciede2000(rgbToLab(...a), rgbToLab(...g));
  return Math.round(100 / (1 + (dE / SCORE_MID) ** SCORE_POW));
}

// ── 評語 ────────────────────────────────────────────────────────
// 色名用 OKLab 色相判斷（CIELAB 的藍紫區會扭曲：耿鬼的紫會被叫成藍）。基準色單位：度。
const HUES = [['red', 27], ['orange', 60], ['yellow', 98], ['green', 143], ['cyan', 200], ['blue', 258], ['purple', 302], ['pink', 355]];
function okHue([r, g, b]) {
  const R = LIN[r], G = LIN[g], B = LIN[b];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return hueOf(1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s);
}
const hueName = (h) => HUES.reduce((a, b) => (hueGap(h, b[1]) < hueGap(h, a[1]) ? b : a))[0];
const HINT_MIN = 4, HINT_STRONG = 12; // 色差分量：低於 MIN 不提；達 STRONG 用重語氣

// 玩家選的色相對正解差在哪：最多兩項，差最多的在前。空陣列＝幾乎一樣。
//   { kind: 'light'|'dark'|'vivid'|'dull', strong }、{ kind: 'toward', hue, strong }（同色系但偏向某色）、
//   { kind: 'family', from: 正解色系, to: 玩家色系 }（色系不同）
export function colorHints(answerHex, guessHex) {
  const a = rgbToLab(...hexToRgb(answerHex)), g = rgbToLab(...hexToRgb(guessHex));
  const ca = Math.hypot(a[1], a[2]), cg = Math.hypot(g[1], g[2]);
  const at = (l, c, h) => [l, c * Math.cos(h / DEG), c * Math.sin(h / DEG)];
  const ha = hueOf(a[1], a[2]), hg = hueOf(g[1], g[2]);
  const out = [];
  // 每次只換一個面向去量色差，三個面向才能互相比大小
  const dL = ciede2000(a, at(g[0], ca, ha)), dC = ciede2000(a, at(a[0], cg, ha));
  if (dL >= HINT_MIN) out.push({ kind: g[0] > a[0] ? 'light' : 'dark', d: dL });
  if (dC >= HINT_MIN) out.push({ kind: cg > ca ? 'vivid' : 'dull', d: dC });
  if (cg >= 8) { // 選到灰色時色相沒有意義
    const c = Math.sqrt(ca * cg), dH = ciede2000(at(a[0], c, ha), at(a[0], c, hg));
    const oa = okHue(hexToRgb(answerHex)), og = okHue(hexToRgb(guessHex)), gap = hueGap(oa, og);
    const from = hueName(oa), to = hueName(og);
    if (dH >= HINT_MIN && gap > 45 && from !== to) out.push({ kind: 'family', from, to, d: dH + 100 }); // 色系錯了最該先講
    else if (dH >= HINT_MIN) {
      // 從正解往玩家的方向走，遇到的第一個基準色
      const dir = (og - oa + 360) % 360 < 180 ? 1 : -1;
      const ahead = (h) => { const d = (dir * (h - oa) + 720) % 360; return d < 10 ? d + 360 : d; };
      out.push({ kind: 'toward', hue: HUES.reduce((x, y) => (ahead(y[1]) < ahead(x[1]) ? y : x))[0], d: dH });
    }
  }
  return out.sort((x, y) => y.d - x.d).slice(0, 2).map(({ d, ...h }) => (h.kind === 'family' ? h : { ...h, strong: d >= HINT_STRONG }));
}

// ── 遮色區 ──────────────────────────────────────────────────────
// 以「色塊」為單位決定遮不遮：先圈出同色系像素（含陰影），被線稿隔開的每一塊再各自比對正解色，
// 整塊同色才遮。這樣陰影不會外露，隔壁的相近色（妙蛙種子的球根、小火龍的火焰）也不會被一起遮掉。
const MASK_HUE = 24;                 // 同色系候選：色相差
const CELL_SAME = 6;                 // 色塊中位色與正解的色差（CIEDE2000，明暗只算一半）低於此＝同一種顏色
const CELL_SHADE = 13, SHADE_HUE = 12; // 再遠一點但色相相同＝同色的另一種深淺；其餘都當別的顏色
const EDGE_HUE = 42, EDGE_STEPS = 3; // 邊緣：往外補幾圈較寬鬆的像素，吃掉反鋸齒與殘邊
const MIN_ALPHA = 60;

// data: RGBA 像素陣列（ImageData.data 或同形狀的 Buffer）。
// 回傳 { mask, shade }：mask 1＝遮色區；shade＝其中屬於「另一種深淺」的像素數（太多代表正解不明確，出題時淘汰）。
export function regionInfo(data, w, h, hex) {
  const n = w * h;
  const target = rgbToLab(...hexToRgb(hex)), [, ta, tb] = target;
  const tHue = hueOf(ta, tb), tC = Math.hypot(ta, tb);
  const floor = Math.max(6, 0.25 * tC);
  const kind = new Uint8Array(n); // 2＝候選、1＝只能當邊緣
  const L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = i * 4;
    if (data[p + 3] <= 8) continue;
    const [l, a, b] = rgbToLab(data[p], data[p + 1], data[p + 2]);
    L[i] = l; A[i] = a; B[i] = b;
    const c = Math.hypot(a, b), gap = hueGap(hueOf(a, b), tHue);
    if (data[p + 3] > MIN_ALPHA && c > floor && gap < MASK_HUE) kind[i] = 2;
    else if (c > 3 && gap < EDGE_HUE) kind[i] = 1;
  }
  const around = (i) => { const x = i % w; return [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w < n ? i + w : -1]; };
  // 內縮一圈再連通，線稿的小缺口才不會把兩塊黏在一起
  const core = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (kind[i] === 2 && around(i).every((j) => j >= 0 && kind[j] === 2)) core[i] = 1;
  const owner = new Uint8Array(n); // 1＝遮、2＝不遮
  const median = (arr, ids) => { const v = Float32Array.from(ids, (i) => arr[i]).sort(); return v[v.length >> 1]; };
  let front = [], shade = 0;
  for (let i = 0; i < n; i++) {
    if (core[i] !== 1) continue;
    const cell = [i];
    core[i] = 2;
    for (let k = 0; k < cell.length; k++) for (const j of around(cell[k])) if (j >= 0 && core[j] === 1) { core[j] = 2; cell.push(j); }
    const m = [(median(L, cell) + target[0]) / 2, median(A, cell), median(B, cell)];
    const d = ciede2000(m, target);
    const isShade = d >= CELL_SAME && d < CELL_SHADE && hueGap(hueOf(m[1], m[2]), tHue) < SHADE_HUE
      && Math.hypot(m[1], m[2]) < tC * 1.1 + 3; // 陰影不會比本色更鮮豔（小火龍的火焰 vs 身體）
    if (isShade) shade += cell.length;
    const own = d < CELL_SAME || isShade ? 1 : 2;
    for (const j of cell) { owner[j] = own; front.push(j); }
  }
  // 往外長回邊緣；兩種色塊同時長，誰近歸誰
  for (let s = 0; s <= EDGE_STEPS && front.length; s++) {
    const next = [];
    for (const i of front) for (const j of around(i)) if (j >= 0 && kind[j] && !owner[j]) { owner[j] = owner[i]; next.push(j); }
    front = next;
  }
  const mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (owner[i] === 1) mask[i] = 1;
  return { mask, shade };
}
export const regionMask = (data, w, h, hex) => regionInfo(data, w, h, hex).mask;
