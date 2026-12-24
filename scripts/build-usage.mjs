// 產生 src/data/usage.json：Champions VGC（雙打）使用率 top-N，
// 每隻附防守屬性（給聯防補洞）+ 常用攻擊招的屬性（給攻擊補洞建議）。
//
// 資料源：Smogon 的 Pokémon Showdown 月統計，取自 pkmn/smogon 的 GitHub 鏡像
// （README 明示彙總統計屬公共領域）。注意是模擬器天梯，不是遊戲內排位。
//   - usage.weighted → 有多少比例的隊伍帶這隻（依高分加權）
//   - moves          → 該寶可夢帶某招的比例
// 招式屬性／分類／中文名取自 PokéAPI /move；寶可夢屬性與中英名取自本 repo 的 pokedex.json。
// runtime 不抓 API：build 時抓快照烤進 usage.json。Smogon 每月初更新，賽制換季後記得重跑。
//
// 用法：npm run build:usage
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = 'https://raw.githubusercontent.com/pkmn/smogon/main/data/stats/gen9championsvgc2026.json';
const TOP_N = 50;
const MIN_MOVE = 0.1;    // 至少一成的人帶才算「常用招」，避免建議冷門配招
const MIN_SEASON = 0.25; // 某賽制的新增寶可夢有這個比例出現在統計裡，才算統計涵蓋該賽制

// Showdown 名 → pokedex.json key（直接轉 slug 對不到的才列）。
// 只列屬性相同的形態；洛托姆家電形態等屬性不同者刻意不列，會進「對不到」清單。
const ALIAS = {
  basculegion: 'basculegion-male', 'basculegion-f': 'basculegion-male',
  indeedee: 'indeedee-male', 'indeedee-f': 'indeedee-female',
  maushold: 'maushold-family-of-four', 'maushold-four': 'maushold-family-of-four',
  toxtricity: 'toxtricity-amped', aegislash: 'aegislash-shield', palafin: 'palafin-zero',
  pyroar: 'pyroar-male', lycanroc: 'lycanroc-midday', squawkabilly: 'squawkabilly-green-plumage',
  meowstic: 'meowstic-male', 'meowstic-m-mega': 'meowstic-mega', 'meowstic-f-mega': 'meowstic-mega',
  'floette-eternal': 'floette', gourgeist: 'gourgeist-average',
  'tauros-paldea-aqua': 'tauros-paldea-aqua-breed', 'tauros-paldea-blaze': 'tauros-paldea-blaze-breed',
  'tauros-paldea-combat': 'tauros-paldea-combat-breed',
  tatsugiri: 'tatsugiri-curly', 'tatsugiri-mega': 'tatsugiri-curly-mega',
};
// 名稱 → slug（小寫、去撇號／句點、空白轉連字號），寶可夢與招式共用。
const slug = (name) => name.toLowerCase().replace(/['’.]/g, '').replace(/\s+/g, '-');

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}
async function pool(items, worker, limit) {
  let i = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (i < items.length) { const idx = i++; await worker(items[idx]); }
  }));
}
const readData = async (f) => JSON.parse(await readFile(join(ROOT, 'src/data', f), 'utf8'));

async function main() {
  const [stats, dex, { seasons }] = await Promise.all([getJson(SOURCE), readData('pokedex.json'), readData('seasons.json')]);
  const keyOf = (name) => { const s = slug(name); return dex[s] ? s : ALIAS[s]; };

  // 併同 key 的形態（幽尾玄魚雌雄：同種族不能同隊，使用率可直接相加；招式依使用率加權平均）。
  const byKey = new Map();
  const unmatched = [];
  for (const [name, p] of Object.entries(stats.pokemon)) {
    const usage = p.usage?.weighted || 0;
    if (!(usage > 0)) continue;
    const key = keyOf(name);
    if (!dex[key]) { unmatched.push({ name, usage }); continue; }
    const e = byKey.get(key) || { key, usage: 0, moves: new Map() };
    e.usage += usage;
    for (const [mv, r] of Object.entries(p.moves || {})) e.moves.set(mv, (e.moves.get(mv) || 0) + r * usage);
    byKey.set(key, e);
  }
  if (byKey.size < TOP_N) throw new Error(`只對到 ${byKey.size} 隻，檢查上游格式是否變動`);
  const top = [...byKey.values()].sort((a, b) => b.usage - a.usage || (a.key < b.key ? -1 : 1)).slice(0, TOP_N);

  // 統計涵蓋到哪個賽制：由新到舊，找第一個「新增寶可夢確實有人用」的。
  const keys = Object.keys(seasons);
  const season = keys.slice().reverse().find((k) => {
    const prev = new Set(seasons[keys[keys.indexOf(k) - 1]]?.members || []);
    const added = seasons[k].members.filter((m) => !prev.has(m));
    return added.filter((m) => byKey.has(m)).length >= added.length * MIN_SEASON;
  });

  const commonMoves = (e) => [...e.moves].filter(([mv, w]) => mv && mv !== 'Nothing' && w / e.usage >= MIN_MOVE)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([mv]) => mv);
  const info = new Map();
  await pool([...new Set(top.flatMap(commonMoves))], async (name) => {
    const j = await getJson(`https://pokeapi.co/api/v2/move/${slug(name)}`);
    info.set(name, {
      nameEn: name, type: j.type.name, status: j.damage_class.name === 'status',
      nameZh: j.names.find((n) => /zh-?hant/i.test(n.language.name))?.name || name,
    });
  }, 8);

  const list = top.map((e, i) => {
    const d = dex[e.key];
    const moves = commonMoves(e).map((m) => info.get(m)).filter((m) => !m.status)
      .map(({ nameEn, type, nameZh }) => ({ nameEn, type, nameZh }));
    return {
      key: e.key, ndex: d.ndex, nameZh: d.nameZh, nameEn: d.nameEn, isMega: !!d.mega,
      rank: i + 1, usagePct: +(e.usage * 100).toFixed(2), types: d.types,
      moveTypes: [...new Set(moves.map((m) => m.type))], moves,
    };
  });
  await writeFile(join(ROOT, 'src/data/usage.json'), JSON.stringify({
    $comment: 'build:usage 由 Smogon（Pokémon Showdown）月統計產生，經 pkmn/smogon 鏡像；VGC 雙打 top-50；勿手改，跑 npm run build:usage 重產。',
    $source: SOURCE,
    format: 'vgc-doubles',
    generatedFrom: 'smogon-pkmn',
    season,
    fetchedAt: new Date().toISOString().slice(0, 10),
    battles: stats.battles,
    list,
  }, null, 2) + '\n');

  console.log(`wrote ${list.length} entries（${stats.battles} 場，涵蓋賽制 ${season}）`);
  console.log('top 8:', list.slice(0, 8).map((o) => `${o.rank}.${o.nameZh} ${o.usagePct}%`).join('  '));
  const noZh = [...info.values()].filter((m) => m.nameZh === m.nameEn).map((m) => m.nameEn);
  if (noZh.length) console.warn('無中文招名（回退英文）：', noZh.join(', '));
  const cut = top[top.length - 1].usage;
  const missed = unmatched.filter((u) => u.usage >= cut);
  if (missed.length) console.warn('使用率夠進榜但對不到 pokedex 的（人工覆核）：', missed.map((u) => `${u.name} ${(u.usage * 100).toFixed(1)}%`).join(', '));
}

main().catch((e) => { console.error(e); process.exit(1); });
