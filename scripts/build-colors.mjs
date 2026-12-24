// 產「猜猜顏色」題庫：從官方立繪自動抽出可出題的代表色 → src/data/colors.json（{ 立繪 id: [hex, …] }）。
//
// 每張圖：色相分布找峰值 → 用畫面同一套 regionInfo 切出遮色區 → 代表色取區內最密集的顏色 → 過濾：
//   太小（面積）、太灰/太黑（猜不出樂趣）、一區混了好幾種顏色（正解不明確）、遮完旁邊還看得到答案（洩漏）。
// 自動篩不掉的例外寫在 EXCLUDE。
//
// 注意：成績碼靠「同一份 colors.json + 同 seed」重現題目；重跑本腳本若改到題庫，舊成績碼的題目會跟著變。
// 用法：node scripts/build-colors.mjs [立繪快取資料夾]   （有給資料夾就先讀 <id>.png，沒有才下載並存入）
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { dirname, join } from 'node:path';
import { ciede2000, hexToRgb, hueGap, hueOf, regionInfo, rgbToHex, rgbToLab } from '../src/color.js';
import { decodePng } from './png.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MIN_AREA = 0.15;     // 遮色區至少佔寶可夢的比例
const MIN_CHROMA = 12;     // 代表色彩度下限（灰白黑不出題）
const MIN_LIGHT = 22;      // 代表色亮度下限
const MAX_SPREAD = 13;     // 區內像素到代表色的色差中位數上限（保證「一區一色」）
const MAX_TAIL = 23;       // 同上，第 85 百分位（擋掉黏著另一種顏色的色塊）
const MAX_LEAK = 0.04;     // 遮完後仍外露、且與正解相近的面積上限

const MAX_SHADE = 0.25;    // 遮色區內「同色但另一種深淺」的色塊佔比上限（保證正解只有一個）
const MAX_RAGGED = 5;      // 遮色區破碎度上限（切在漸層中間、斑駁不成形）

// 破碎度：遮色區邊界兩側幾乎同色的長度 / √面積。乾淨的邊界會落在線稿或另一塊顏色上，兩側差很多。
function ragged(data, w, h, mask) {
  let soft = 0, area = 0;
  const lab = (i) => rgbToLab(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  for (let i = 0; i < w * h; i++) {
    if (!mask[i]) continue;
    area++;
    for (const j of [i - 1, i + 1, i - w, i + w]) {
      if (j < 0 || j >= w * h || mask[j] || data[j * 4 + 3] < 200) continue;
      const a = lab(i), b = lab(j);
      if (a[0] > 30 && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 7) soft++;
    }
  }
  return soft / Math.sqrt(area);
}

// 人工排除：立繪 id → 要剔除的 hex（或 true＝整隻不出）。
const EXCLUDE = {
  101: true, // 頑皮雷彈：反光大，抽到的是灰粉色而非紅色
};

export function colorsOf({ w, h, data }) {
  const px = [];
  for (let i = 0; i < w * h; i++) {
    if (i % w % 2 || Math.floor(i / w) % 2) continue; // 統計只取 1/4 像素（夠準、快很多），遮色區仍用全圖
    const p = i * 4;
    if (data[p + 3] <= 60) continue;
    const lab = rgbToLab(data[p], data[p + 1], data[p + 2]);
    px.push({ i, lab, c: Math.hypot(lab[1], lab[2]), hue: hueOf(lab[1], lab[2]) });
  }
  // 色相直方圖（每度一格、±4 平滑）
  const hist = new Float64Array(360);
  for (const q of px) if (q.c > MIN_CHROMA && q.lab[0] > MIN_LIGHT) hist[Math.floor(q.hue) % 360]++;
  const smooth = Array.from({ length: 360 }, (_, d) => { let s = 0; for (let k = -4; k <= 4; k++) s += hist[(d + k + 360) % 360] * (5 - Math.abs(k)); return s; });
  const out = [], found = [];
  for (const d of [...smooth.keys()].sort((a, b) => smooth[b] - smooth[a] || a - b)) {
    if (!smooth[d] || out.length >= 8) break;
    if (smooth[d] < smooth[(d + 1) % 360] || smooth[d] < smooth[(d + 359) % 360]) continue; // 只看峰值
    if (out.some((o) => hueGap(o.hue, d) < 10)) continue;
    const near = px.filter((q) => q.c > MIN_CHROMA && q.lab[0] > MIN_LIGHT && hueGap(q.hue, d) < 10);
    if (near.length < px.length * MIN_AREA * 0.5) continue;
    // 代表色：Lab 5 單位格子的最密集處（含相鄰格），取該處像素平均
    const cell = new Map();
    const id = (a, b, c) => (a + 50) * 1e6 + (b + 50) * 1e3 + (c + 50);
    for (const q of near) { q.g = q.lab.map((v) => Math.round(v / 5)); const k = id(...q.g); cell.set(k, (cell.get(k) || 0) + 1); }
    let best = null, bestN = -1;
    const seen = new Set();
    for (const q of near) {
      const k = id(...q.g);
      if (seen.has(k)) continue;
      seen.add(k);
      let n = 0;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) n += cell.get(id(q.g[0] + a, q.g[1] + b, q.g[2] + c)) || 0;
      if (n > bestN) { bestN = n; best = q.g; }
    }
    const core = near.filter((q) => q.g.every((v, k) => Math.abs(v - best[k]) <= 1));
    const sum = [0, 0, 0];
    for (const q of core) for (let k = 0; k < 3; k++) sum[k] += data[q.i * 4 + k];
    const hex = rgbToHex(sum.map((v) => v / core.length));
    const lab = rgbToLab(...hexToRgb(hex));
    if (Math.hypot(lab[1], lab[2]) < MIN_CHROMA || lab[0] < MIN_LIGHT) continue;

    const { mask, shade } = regionInfo(data, w, h, hex);
    if (shade > MAX_SHADE * mask.reduce((s, v) => s + v, 0)) continue;
    let area = 0, leak = 0;
    const spread = [];
    for (const q of px) {
      const dE = ciede2000(q.lab, lab);
      if (mask[q.i]) { area++; spread.push(dE); } else if (dE < 7) leak++;
    }
    spread.sort((a, b) => a - b);
    if (area / px.length < MIN_AREA || leak / px.length > MAX_LEAK || spread[spread.length >> 1] > MAX_SPREAD || spread[Math.floor(spread.length * 0.85)] > MAX_TAIL) continue;
    if (ragged(data, w, h, mask) > MAX_RAGGED) continue;
    // 和已收的區重疊過半＝同一題，跳過
    const same = found.some((m) => { let both = 0, either = 0; for (const q of px) { both += m[q.i] & mask[q.i]; either += m[q.i] | mask[q.i]; } return both / either > 0.4; });
    if (same) continue;
    found.push(mask);
    out.push({ hue: d, hex });
  }
  return out.map((o) => o.hex);
}

async function load(id, url, cache) {
  const file = cache && join(cache, `${id}.png`);
  if (file) { try { return await readFile(file); } catch { /* 沒快取 → 下載 */ } }
  for (let tries = 0; ; tries++) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      const buf = Buffer.from(await r.arrayBuffer());
      if (file) await writeFile(file, buf);
      return buf;
    } catch (e) { if (tries >= 3) throw e; }
  }
}

async function main() {
  const cache = process.argv[2];
  if (cache) await mkdir(cache, { recursive: true });
  const urls = new Map();
  for (const f of ['dex-national.json', 'pokedex.json']) {
    for (const p of Object.values(JSON.parse(await readFile(join(ROOT, 'src/data', f), 'utf8')))) {
      const m = /(\d+)\.png$/.exec(p.image);
      if (m) urls.set(Number(m[1]), p.image);
    }
  }
  const jobs = [...urls].sort((a, b) => a[0] - b[0]);
  const n = Math.min(8, availableParallelism());
  const parts = await Promise.all(Array.from({ length: n }, (_, k) => new Promise((res, rej) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { jobs: jobs.filter((_, i) => i % n === k), cache } });
    w.once('message', res); w.once('error', rej);
  })));
  const failed = parts.flatMap((p) => p.failed);
  if (failed.length) { console.error('failed (colors.json not written):', failed); process.exit(1); }
  const lines = parts.flatMap((p) => p.rows).sort((a, b) => a[0] - b[0])
    .map(([id, hexes]) => [id, EXCLUDE[id] === true ? [] : hexes.filter((x) => !(EXCLUDE[id] || []).includes(x))])
    .filter(([, hexes]) => hexes.length)
    .map(([id, hexes]) => `"${id}":${JSON.stringify(hexes)}`);
  await writeFile(join(ROOT, 'src/data/colors.json'), `{\n${lines.join(',\n')}\n}\n`);
  console.log(`${lines.length} / ${jobs.length} artworks usable`);
}

async function work() {
  const rows = [], failed = [];
  for (const [id, url] of workerData.jobs) {
    try { rows.push([id, colorsOf(decodePng(await load(id, url, workerData.cache)))]); } catch (e) { failed.push(`${id}: ${e.message}`); }
  }
  parentPort.postMessage({ rows, failed });
}

(isMainThread ? main() : work()).catch((e) => { console.error(e); process.exit(1); });
