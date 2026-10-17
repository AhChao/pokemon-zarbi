// 由 src/data/seasons.json 的名單，向 PokéAPI 抓「種族值速度 + 中/英名 + 立繪」，
// 產出 src/data/pokedex.json。離線執行一次（`npm run build:dex`），runtime 不抓 API。
//
// 用法：node scripts/build-pokedex.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { formName } from './formname.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const API = 'https://pokeapi.co/api/v2';
const CONCURRENCY = 8;

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

// PokéAPI 的 stat 名 → 我們的短鍵。
const STAT_KEYS = {
  hp: 'hp', attack: 'atk', defense: 'def',
  'special-attack': 'spa', 'special-defense': 'spd', speed: 'spe',
};

// PokéAPI 後來改名的形態：key 維持舊名（成績碼的題庫排序不變），抓取改用新名。
// meowstic-mega → meowstic-male-mega（與 female-mega 同六圍；Serebii 只列一列）。
// floette → floette-eternal：《冠軍》的花葉蒂只有 Z-A 的永恆之花形態（Serebii 頁：Stats - Eternal Floette，
// 總和 551、速度 92；Mega Floette 的原型）。PokéAPI 的預設 floette 是普通形態（總和 371、速度 52），
// 用它會讓速度題與立繪都錯（2026-10 由 verify-champions-roster.mjs 的種族值對帳抓到）。
const API_NAME = { 'meowstic-mega': 'meowstic-male-mega', floette: 'floette-eternal' };

async function fetchEntry(name) {
  const p = await getJson(`${API}/pokemon/${API_NAME[name] || name}`);
  // 完整種族值：種族值幾乎不會調整，存成本地靜態資料（可離線分析、解鎖 BST 模式）。
  const stats = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
  for (const s of p.stats) {
    const k = STAT_KEYS[s.stat.name];
    if (k) stats[k] = s.base_stat;
  }
  const bst = stats.hp + stats.atk + stats.def + stats.spa + stats.spd + stats.spe;
  const speed = stats.spe;
  const image = p.sprites?.other?.['official-artwork']?.front_default
    || `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${p.id}.png`;

  const species = await getJson(p.species.url);
  const zh = species.names.find((n) => n.language.name === 'zh-hant')?.name;
  const enBase = species.names.find((n) => n.language.name === 'en')?.name
    || name.replace(/-/g, ' ');

  const { zh: nameZh, en: nameEn, mega: isMega } = formName(name, zh || enBase, enBase);
  const types = p.types.map((t) => t.type.name); // 屬性（英文鍵，供圖鑑過濾）

  // ndex = 種族的國家圖鑑編號（各形態共用）→ 供「我是誰」依世代分池用，
  // 不受 Mega/地區形態的 form id（>10000）影響。
  return { key: name, dex: p.id, ndex: species.id, speed, stats, bst, nameZh, nameEn: nameEn.trim(), types, image, mega: isMega };
}

async function pool(items, worker, limit) {
  const out = [];
  let i = 0;
  const runners = Array.from({ length: limit }, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
  return out;
}

async function main() {
  const seasonsRaw = JSON.parse(await readFile(join(ROOT, 'src/data/seasons.json'), 'utf8'));
  const names = new Set();
  for (const s of Object.values(seasonsRaw.seasons)) {
    for (const m of s.members) names.add(m);
  }
  const manual = { ...seasonsRaw.manual };
  delete manual.$comment;
  // 手動條目不向 API 抓。
  for (const k of Object.keys(manual)) names.delete(k);

  const list = [...names];
  console.log(`fetching ${list.length} entries from PokéAPI (concurrency ${CONCURRENCY})…`);

  const dex = {};
  const failed = [];
  const results = await pool(list, async (name) => {
    try {
      return await fetchEntry(name);
    } catch (e) {
      failed.push(`${name}: ${e.message}`);
      return null;
    }
  }, CONCURRENCY);

  for (const r of results) if (r) dex[r.key] = { dex: r.dex, ndex: r.ndex, speed: r.speed, stats: r.stats, bst: r.bst, nameZh: r.nameZh, nameEn: r.nameEn, types: r.types, image: r.image, mega: r.mega };
  for (const [k, v] of Object.entries(manual)) dex[k] = v;

  // 依 key 排序，產生穩定輸出（quiz 重現所需的決定性）。
  const sorted = Object.fromEntries(Object.keys(dex).sort().map((k) => [k, dex[k]]));
  await writeFile(join(ROOT, 'src/data/pokedex.json'), JSON.stringify(sorted, null, 2) + '\n');

  console.log(`wrote ${Object.keys(sorted).length} entries to src/data/pokedex.json`);
  if (failed.length) console.warn(`\n${failed.length} failed (補到 seasons.json 的 manual 區塊):\n` + failed.join('\n'));
}

main().catch((e) => { console.error(e); process.exit(1); });
