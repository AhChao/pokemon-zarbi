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

// ── 遮色區 ──────────────────────────────────────────────────────
// 同色系（色相接近）的像素整片遮掉，包含陰影與反光——只遮正解附近的顏色會讓陰影洩漏答案。
export const MASK_HUE = 20;        // 主體：色相差在此之內
const EDGE_HUE = 42, EDGE_STEPS = 3; // 邊緣：往外補幾圈較寬鬆的同色系像素，吃掉反鋸齒與殘邊
const MIN_ALPHA = 60;

// data: RGBA 像素陣列（ImageData.data 或同形狀的 Buffer）。回傳 Uint8Array，1＝遮色區。
export function regionMask(data, w, h, hex) {
  const n = w * h;
  const [, ta, tb] = rgbToLab(...hexToRgb(hex));
  const tHue = hueOf(ta, tb);
  const floor = Math.max(6, 0.25 * Math.hypot(ta, tb));
  const mask = new Uint8Array(n), loose = new Uint8Array(n);
  let frontier = [];
  for (let i = 0; i < n; i++) {
    const p = i * 4;
    if (data[p + 3] <= 8) continue;
    const [, a, b] = rgbToLab(data[p], data[p + 1], data[p + 2]);
    const c = Math.hypot(a, b), gap = hueGap(hueOf(a, b), tHue);
    if (data[p + 3] > MIN_ALPHA && c > floor && gap < MASK_HUE) { mask[i] = 1; frontier.push(i); }
    else if (c > 3 && gap < EDGE_HUE) loose[i] = 1;
  }
  for (let s = 0; s < EDGE_STEPS; s++) {
    const next = [];
    for (const i of frontier) {
      const x = i % w;
      for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j >= 0 && j < n && loose[j] && !mask[j]) { mask[j] = 1; next.push(j); }
      }
    }
    frontier = next;
  }
  return mask;
}
