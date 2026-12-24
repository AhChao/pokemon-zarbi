// 由 PokéAPI form 名 + 種族中/英名，產官方顯示名。
// Mega → 「超級…X/Y/Z」/「Mega …」；地區形態 → 「阿羅拉/伽勒爾/洗翠/帕底亞…」/「Alolan…」；
// 帕底亞肯泰羅再分 breed（鬥戰/火炎/流水種）。build-pokedex 與 build-national-dex 共用，避免命名漂移。

const REGION = {
  alola: { zh: '阿羅拉', en: 'Alolan' },
  galar: { zh: '伽勒爾', en: 'Galarian' },
  hisui: { zh: '洗翠', en: 'Hisuian' },
  paldea: { zh: '帕底亞', en: 'Paldean' },
};
const BREED = {
  'combat-breed': { zh: '鬥戰種', en: 'Combat Breed' },
  'blaze-breed': { zh: '火炎種', en: 'Blaze Breed' },
  'aqua-breed': { zh: '流水種', en: 'Aqua Breed' },
};

// 同一種族在名單裡「各佔一列」的性別／樣子形態（Serebii 冠軍名單的 Indeedee ×2、Toxtricity ×2）：
// 兩隻中英名會一模一樣，所以補官方形態名當限定詞。字串取自 PokéAPI /pokemon-form 的 form_names
// （zh-hant「雄性的樣子」「高調的樣子」、en「Male」「Amped Form」），去掉「的樣子」「 Form」後綴。
const FORM_QUALIFIER = {
  'indeedee-male': { zh: '雄性', en: 'Male' },
  'indeedee-female': { zh: '雌性', en: 'Female' },
  'toxtricity-amped': { zh: '高調', en: 'Amped' },
  'toxtricity-low-key': { zh: '低調', en: 'Low Key' },
  // 米立龍三種姿勢（form_names「上弓姿勢」「Curly Form」…），各自的 Mega 也各佔一列。
  'tatsugiri-curly': { zh: '上弓', en: 'Curly' },
  'tatsugiri-droopy': { zh: '下垂', en: 'Droopy' },
  'tatsugiri-stretchy': { zh: '平挺', en: 'Stretchy' },
};

export function megaTag(name) {
  if (!name.includes('-mega')) return null;
  if (name.endsWith('-mega-x')) return 'X';
  if (name.endsWith('-mega-y')) return 'Y';
  if (name.endsWith('-mega-z')) return 'Z';
  return '';
}

// 回傳 { zh, en, mega }。
export function formName(name, baseZh, enBase) {
  const mt = megaTag(name);
  if (mt !== null) {
    const mq = FORM_QUALIFIER[name.replace(/-mega$/, '')];
    return { zh: `超級${baseZh}${mt}${mq ? `（${mq.zh}）` : ''}`, en: `Mega ${enBase}${mt ? ' ' + mt : ''}${mq ? ` (${mq.en})` : ''}`, mega: true };
  }
  for (const [tag, r] of Object.entries(REGION)) {
    if (name.includes(`-${tag}`)) {
      let zh = `${r.zh}${baseZh}`;
      let en = `${r.en} ${enBase}`;
      for (const [suffix, b] of Object.entries(BREED)) {
        if (name.includes(suffix)) { zh += `（${b.zh}）`; en += ` (${b.en})`; break; }
      }
      return { zh, en, mega: false };
    }
  }
  const q = FORM_QUALIFIER[name];
  if (q) return { zh: `${baseZh}（${q.zh}）`, en: `${enBase} (${q.en})`, mega: false };
  return { zh: baseZh, en: enBase, mega: false };
}
