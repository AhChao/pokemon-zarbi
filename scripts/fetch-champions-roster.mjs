// 從 Serebii《冠軍》圖鑑索引爬出遊戲內所有 species，再用 PokéAPI varieties
// 展開成「預設形態 + 各 Mega」的 form 名清單，寫回 src/data/seasons.json 的 members。
//
// 流程設計（可靠性重點）：
//   1. 不靠 LLM 摘要——直接抓索引頁 HTML，用 regex 取 /pokedex-champions/<slug>/。
//   2. 每個 slug 丟 PokéAPI /pokemon-species 驗證；varieties 的 is_default 自動處理
//      像 pyroar→pyroar-male 這種陷阱，含 'mega' 的 variety 自動納入（PokéAPI 已收錄
//      《冠軍》新 Mega）。404 的 slug 會列出供人工覆核，不會靜默吞掉。
//   3. M-D = 全部；M-C = M-D 減掉 M-D 新增（MD_ADDED）；M-B = M-C 減掉 M-C 新增（MC_ADDED）；M-A = M-B 減掉 M-B 新增（MB_ADDED）。
//   4. 跑完務必接 `node scripts/verify-champions-roster.mjs`：用 Serebii 各 Regulation 頁與種族值頁交叉驗證。
//
// 用法：node scripts/fetch-champions-roster.mjs  然後  npm run build:dex
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const API = 'https://pokeapi.co/api/v2';
const INDEX = 'https://www.serebii.net/pokedex-champions/';
const CONCURRENCY = 8;

// 《冠軍》賽制明文不開放、卻會被 PokéAPI varieties / Serebii 圖鑑頁渲染出來的形態（見 pokemon-data-fetch skill 鐵則 5）。
// 目前為空：Mega Z（Absol／Garchomp／Lucario）曾因未實裝而硬擋，Regulation M-C（2026-09-09）起開放，
// 已移到 MC_ADDED。日後再遇到「形態存在但賽制未開放」的才加回這裡。
const CHAMPIONS_BANNED = new Set([]);

// 逐版本的新增（Serebii「Regulation M-x → Newly Useable Pokémon」，以 form 名記）。最新版 = 全部、往前逐版減。
// M-D（2026-12-02）：米立龍三種姿勢與各自的 Mega 在 Serebii 各佔一列，照列。
// 甲賀忍蛙（牽絆變身）只差特性，六圍／屬性／外觀都與一般甲賀忍蛙相同 → 不另列（verify 端有對應例外）。
const MD_ADDED = new Set([
  'grumpig', 'flygon', 'zangoose', 'seviper', 'kecleon', 'regirock', 'regice', 'registeel',
  'latias', 'latias-mega', 'latios', 'latios-mega', 'porygon-z', 'heatran', 'heatran-mega', 'regigigas', 'cryogonal',
  'cobalion', 'terrakion', 'virizion', 'regieleki', 'regidrago', 'grafaiai', 'flamigo', 'dondozo',
  'tatsugiri-curly', 'tatsugiri-droopy', 'tatsugiri-stretchy',
  'tatsugiri-curly-mega', 'tatsugiri-droopy-mega', 'tatsugiri-stretchy-mega',
]);
// 多列同種族的（Persian ×2、Toxtricity ×2、Indeedee ×2）是各自獨立的名單項目 → 非預設形態列在 EXTRA_FORMS。
const MC_ADDED = new Set([
  'wigglytuff', 'persian', 'persian-alola', 'farfetchd', 'mr-mime', 'swalot', 'salamence', 'salamence-mega',
  'absol-mega-z', 'garchomp-mega-z', 'lucario-mega-z', 'gogoat', 'golisopod', 'golisopod-mega', 'rillaboom',
  'cinderace', 'inteleon', 'thievul', 'toxtricity-amped', 'toxtricity-low-key', 'grapploct', 'perrserker',
  'sirfetchd', 'pincurchin', 'indeedee-male', 'indeedee-female', 'pawmot', 'arboliva', 'squawkabilly-green-plumage',
  'mabosstiff', 'baxcalibur', 'baxcalibur-mega',
]);
// 預設形態以外、Serebii 另列一列的形態（不會被 is_default / -mega 展開抓到）。
const EXTRA_FORMS = ['toxtricity-low-key', 'indeedee-female', 'tatsugiri-droopy', 'tatsugiri-stretchy'];

// M-B 相對 M-A 的新增（Serebii「Newly Useable」+ v1.1.0 新 Mega）。M-A = M-B 減這些。
// 2026-10 交叉驗證補上漏列的 mawile-mega / metagross-mega（Serebii M-A 頁沒有它們，M-B 頁才有）。
const MB_ADDED = new Set([
  'vileplume', 'qwilfish', 'sceptile', 'blaziken', 'swampert', 'mawile', 'metagross',
  'staraptor', 'musharna', 'scolipede', 'scrafty', 'eelektross', 'pyroar-male', 'malamar',
  'barbaracle', 'dragalge', 'grimmsnarl', 'falinks', 'overqwil', 'houndstone', 'annihilape', 'gholdengo',
  'sceptile-mega', 'blaziken-mega', 'swampert-mega', 'raichu-mega-x', 'raichu-mega-y',
  'staraptor-mega', 'scolipede-mega', 'scrafty-mega', 'eelektross-mega', 'pyroar-mega',
  'malamar-mega', 'barbaracle-mega', 'dragalge-mega', 'falinks-mega', 'mawile-mega', 'metagross-mega',
]);

// PokéAPI 後來把部分形態改名：保留舊 key（不動既有成績碼的題庫排序），內容改抓新名。
// 這裡只做「roster 端」的歸一；build-pokedex.mjs 有對應的「抓取端」別名。
const FORM_ALIAS = { 'meowstic-male-mega': 'meowstic-mega' };
const FORM_DROP = new Set(['meowstic-female-mega']); // 與 male-mega 同六圍、Serebii 只列一列

async function getText(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.text();
}
async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
}

async function pool(items, worker, limit) {
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (i < items.length) { const idx = i++; out[idx] = await worker(items[idx]); }
  }));
  return out;
}

async function main() {
  console.log('crawling Serebii Champions pokédex index…');
  const html = await getText(INDEX);
  // 注意字元集要含 . 和 '：Serebii 的網址是 mr.mime、mr.rime、farfetch'd、sirfetch'd，漏掉會讓這幾隻被靜默丟棄。
  const slugs = [...new Set([...html.matchAll(/\/pokedex-champions\/([a-z0-9.'-]+)\//g)].map((m) => m[1]))]
    .filter((s) => s !== 'stat');
  const apiSlug = (s) => s.replace(/'/g, '').replace(/\./g, '-'); // mr.mime→mr-mime、farfetch'd→farfetchd
  console.log(`found ${slugs.length} species slugs`);

  const notFound = [];
  const perSpecies = await pool(slugs, async (slug) => {
    let species;
    try {
      species = await getJson(`${API}/pokemon-species/${apiSlug(slug)}`);
    } catch {
      notFound.push(slug);
      return [];
    }
    const forms = [];
    for (const v of species.varieties) {
      const name = v.pokemon.name;
      if (FORM_DROP.has(name)) continue;
      if ((v.is_default || name.includes('-mega')) && !CHAMPIONS_BANNED.has(name)) forms.push(FORM_ALIAS[name] || name);
    }
    return forms;
  }, CONCURRENCY);

  const all = [...new Set([...perSpecies.flat(), ...EXTRA_FORMS])].sort(); // M-D（現行全名單）
  const mc = all.filter((n) => !MD_ADDED.has(n));
  const mb = mc.filter((n) => !MC_ADDED.has(n));
  const ma = mb.filter((n) => !MB_ADDED.has(n));

  // 地區形態（-alola/-galar/-hisui/-paldea）是 Serebii species 頁的 form toggle，PokéAPI varieties
  // 的 is_default 不含、也非 mega，故上面展開抓不到 → 由 seasons.json 既有名單「人工維護」並在此保留，
  // 避免重跑時被覆蓋掉。
  const REGIONAL = /-(alola|galar|hisui|paldea)/;
  const seasons = JSON.parse(await readFile(join(ROOT, 'src/data/seasons.json'), 'utf8'));
  const keepRegional = (computed, existing) =>
    [...new Set([...computed, ...existing.filter((m) => REGIONAL.test(m))])].sort();
  // 地區形態：M-C 在 M-B 既有的人工清單上加 persian-alola（Serebii Persian 頁有「Stats - Alolan Persian」區塊，2026-10 驗證）。
  const prevB = seasons.seasons['m-b'].members;
  const mcRegional = [...new Set([...prevB.filter((m) => REGIONAL.test(m)), 'persian-alola'])];
  const mbRegional = prevB.filter((m) => REGIONAL.test(m) && !MC_ADDED.has(m));
  seasons.seasons['m-a'].members = keepRegional(ma, seasons.seasons['m-a'].members.filter((m) => !MC_ADDED.has(m)));
  seasons.seasons['m-b'].members = keepRegional(mb, mbRegional);
  seasons.seasons['m-c'] = { label: '賽制 M-C', members: keepRegional(mc, mcRegional) };
  seasons.seasons['m-d'] = { label: '賽制 M-D', members: keepRegional(all, mcRegional) }; // M-D 沒有新增地區形態
  await writeFile(join(ROOT, 'src/data/seasons.json'), JSON.stringify(seasons, null, 2) + '\n');

  console.log(`M-A members: ${ma.length}`);
  console.log(`M-B members: ${mb.length}`);
  console.log(`M-C members: ${seasons.seasons['m-c'].members.length}`);
  console.log(`M-D members: ${seasons.seasons['m-d'].members.length}`);
  if (notFound.length) {
    console.warn(`\n${notFound.length} slugs not on PokéAPI (人工覆核，必要時放 manual):\n` + notFound.join(', '));
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
