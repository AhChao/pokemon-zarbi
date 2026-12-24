// 唯讀驗證：把 seasons.json + pokedex.json 拿去跟 Serebii 對帳，不寫任何檔。
// 每次更新賽季（fetch-champions-roster → build:dex）之後都要跑，有任何差異就 exit 1。
//
//   1. 名單：Serebii「Regulation M-x → Newly Useable Pokémon」逐版累加，與各賽季的
//      「每個圖鑑編號有幾列（含地區／性別形態）」與「哪些種族有 Mega」逐一比對。
//      這一關抓得到：靜默被丟掉的種族（例：網址含 . 或 ' 的 mr.mime / farfetch'd）、
//      該版本還沒開放卻被放進去的 Mega、漏列的非預設形態。
//   2. 種族值：pokedex.json 每一隻的六圍，必須出現在 Serebii 該種族頁的「Base Stats」區塊
//      （欄序固定 HP/攻/防/特攻/特防/速度）。Mega 另外要求總和 = 原型 +100。
//
// 用法：node scripts/verify-champions-roster.mjs [m-a m-b m-c ...]（預設驗 seasons.json 裡全部賽季）
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SEREBII = 'https://www.serebii.net';
const UA = { 'User-Agent': 'Mozilla/5.0' };
const CONCURRENCY = 6;
// 只差特性、六圍屬性外觀都相同而刻意不另列的項目（甲賀忍蛙・牽絆變身）。
const isAbilityOnlyRow = (r) => r.dex === 658 && r.name.includes('Battle Bond');

const getText = async (url) => {
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.text();
};
const toLines = (html) => html
  .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '')
  .replace(/<[^>]+>/g, '\n')
  .replace(/&eacute;/g, 'é').replace(/&amp;/g, '&').replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
  .split('\n').map((l) => l.trim()).filter(Boolean);

// Regulation 頁 → [{ dex, name }]：「Newly Useable Pokémon」表的每一列（#0040 / 名稱 / 日文名）。
async function regulationRows(season) {
  const L = toLines(await getText(`${SEREBII}/pokemonchampions/rankedbattle/regulation${season}.shtml`));
  const start = L.indexOf('Newly Useable Pokémon');
  if (start < 0) throw new Error(`regulation ${season}: 找不到 Newly Useable Pokémon 區塊（頁面改版？）`);
  const rows = [];
  for (let i = start; i < L.length - 1; i++) {
    if (L[i] === 'Newly Added Items' || L[i] === 'Game Names') break;
    if (/^#\d{4}$/.test(L[i])) { rows.push({ dex: Number(L[i].slice(1)), name: L[i + 2]?.startsWith('(') ? `${L[i + 1]} ${L[i + 2]}` : L[i + 1] }); i++; }
  }
  return rows.filter((r) => !isAbilityOnlyRow(r));
}

const parseBlocks = (html) => {
  const t = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '')
    .replace(/<[^>]+>/g, '|').replace(/&nbsp;/g, ' ').replace(/\|[\s|]*/g, '|');
  const out = [];
  const re = /Base Stats - Total: (\d+)\|(\d+)\|(\d+)\|(\d+)\|(\d+)\|(\d+)\|(\d+)\|/g;
  let m;
  while ((m = re.exec(t))) out.push(m.slice(2, 8).join(','));
  return out;
};

async function main() {
  const seasons = JSON.parse(await readFile(join(ROOT, 'src/data/seasons.json'), 'utf8')).seasons;
  const dex = JSON.parse(await readFile(join(ROOT, 'src/data/pokedex.json'), 'utf8'));
  const keys = Object.keys(seasons);
  const want = process.argv.slice(2).length ? process.argv.slice(2) : keys;
  const problems = [];

  // ── 1. 名單 ──
  let cumulative = [];
  for (const k of keys) {
    cumulative = cumulative.concat(await regulationRows(k));
    if (!want.includes(k)) continue;
    const sRows = new Map(), sMega = new Set();
    for (const r of cumulative) {
      if (r.name.startsWith('Mega ')) sMega.add(r.dex);
      else sRows.set(r.dex, (sRows.get(r.dex) || 0) + 1);
    }
    const oRows = new Map(), oMega = new Set();
    for (const m of seasons[k].members) {
      const e = dex[m];
      if (!e) { problems.push(`${k}: ${m} 不在 pokedex.json`); continue; }
      if (e.mega) oMega.add(e.ndex); else oRows.set(e.ndex, (oRows.get(e.ndex) || 0) + 1);
    }
    for (const d of new Set([...sRows.keys(), ...oRows.keys()])) {
      if ((sRows.get(d) || 0) !== (oRows.get(d) || 0)) problems.push(`${k}: #${d} 列數 Serebii=${sRows.get(d) || 0} 我們=${oRows.get(d) || 0}`);
    }
    for (const d of new Set([...sMega, ...oMega])) {
      if (sMega.has(d) !== oMega.has(d)) problems.push(`${k}: #${d} Mega Serebii=${sMega.has(d)} 我們=${oMega.has(d)}`);
    }
    console.log(`${k}: Serebii 非 Mega ${[...sRows.values()].reduce((a, b) => a + b, 0)} 列、Mega 種族 ${sMega.size}；我們 ${seasons[k].members.length} 筆`);
  }

  // ── 2. 種族值（全部 pokedex 條目）──
  const indexHtml = await getText(`${SEREBII}/pokedex-champions/`);
  const slugOf = new Map();
  for (const m of indexHtml.matchAll(/value="\/pokedex-champions\/([^/"]+)\/">0*(\d+) /g)) slugOf.set(Number(m[2]), m[1]);
  const bySlug = new Map();
  for (const [key, e] of Object.entries(dex)) {
    const slug = slugOf.get(e.ndex);
    if (!slug) { problems.push(`${key}: Serebii 索引找不到 #${e.ndex}`); continue; }
    (bySlug.get(slug) || bySlug.set(slug, []).get(slug)).push([key, e]);
  }
  const slugs = [...bySlug.keys()];
  let i = 0;
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (i < slugs.length) {
      const slug = slugs[i++];
      let blocks;
      try { blocks = parseBlocks(await getText(`${SEREBII}/pokedex-champions/${encodeURIComponent(slug).replace(/%2E/g, '.')}/`)); }
      catch (e) { problems.push(`${slug}: ${e.message}`); continue; }
      for (const [key, e] of bySlug.get(slug)) {
        const six = [e.stats.hp, e.stats.atk, e.stats.def, e.stats.spa, e.stats.spd, e.stats.spe].join(',');
        if (!blocks.includes(six)) problems.push(`${key}: 六圍 ${six} 不在 Serebii ${slug} 頁（${blocks.join(' | ')}）`);
      }
    }
  }));
  for (const [key, e] of Object.entries(dex)) {
    if (!e.mega) continue;
    const base = Object.entries(dex).find(([k, b]) => !b.mega && b.ndex === e.ndex && key.startsWith(k.split('-')[0]));
    if (base && e.bst - base[1].bst !== 100) problems.push(`${key}: Mega 總和 ${e.bst}，原型 ${base[0]} ${base[1].bst}，差 ${e.bst - base[1].bst}（應為 100）`);
  }
  console.log(`種族值：${Object.keys(dex).length} 筆對照 ${slugs.length} 個 Serebii 種族頁`);

  if (problems.length) {
    console.error(`\n${problems.length} 個差異：\n` + problems.map((p) => '  - ' + p).join('\n'));
    process.exit(1);
  }
  console.log('OK：名單與種族值與 Serebii 一致');
}

main().catch((e) => { console.error(e); process.exit(1); });
