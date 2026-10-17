// 「我是誰」依語言的名字規則：目標名、正規化、地區前綴。判定（quiz.js）與提示（who.js）共用這一份，
// 不要在別處另寫第二份。純函式、不依賴 DOM / i18n 狀態，語言一律由呼叫端傳入。

// 地區形態前綴（依 key 後綴判定）。
export const REGION_PREFIX = {
  zh: { '-alola': '阿羅拉', '-galar': '伽勒爾', '-hisui': '洗翠', '-paldea': '帕底亞' },
  en: { '-alola': 'Alolan', '-galar': 'Galarian', '-hisui': 'Hisuian', '-paldea': 'Paldean' },
};

export const normLang = (lang) => (lang === 'en' ? 'en' : 'zh');

// 該語言的正解名。
export function targetName(q, lang) {
  return normLang(lang) === 'en' ? (q.nameEn || '') : (q.nameZh || '');
}

// 英文名正規化：折疊重音（Flabébé→flabebe）、♀/♂→f/m、全形→半形、小寫，其餘非英數一律略過
// （空白、連字號、撇號、句點、冒號、括號都不影響比對：Mr. Mime＝mrmime、Type: Null＝typenull）。
const ROMAN_DIGIT = { 'Ⅰ': '1', 'Ⅱ': '2', 'Ⅲ': '3', 'Ⅳ': '4', 'Ⅴ': '5', 'Ⅵ': '6', 'Ⅶ': '7', 'Ⅷ': '8', 'Ⅸ': '9', 'Ⅹ': '10', 'ⅰ': '1', 'ⅱ': '2', 'ⅲ': '3', 'ⅳ': '4', 'ⅴ': '5', 'ⅵ': '6', 'ⅶ': '7', 'ⅷ': '8', 'ⅸ': '9', 'ⅹ': '10' };
export function normalizeNameEn(s) {
  return String(s == null ? '' : s)
    .replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/[Ⅰ-ⅻ]/g, (c) => ROMAN_DIGIT[c] || c)
    .replace(/♀/g, 'f').replace(/♂/g, 'm')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

// 名字開頭的地區前綴；非地區形態回 ''。
export function regionPrefixFor(q, lang) {
  const l = normLang(lang);
  const name = targetName(q, l), key = q.key || '';
  const table = REGION_PREFIX[l];
  for (const tag in table) {
    if (key.includes(tag) && name.startsWith(table[tag])) return table[tag];
  }
  return '';
}

// Mega 形態前綴：名字本身就含，提示一律直接露出（玩家才知道這題是 Mega、答案帶不帶前綴都行）。
export const MEGA_PREFIX = { zh: '超級', en: 'Mega' };

export function megaPrefixFor(q, lang) {
  if (!q.mega) return '';
  const l = normLang(lang);
  return targetName(q, l).startsWith(MEGA_PREFIX[l]) ? MEGA_PREFIX[l] : '';
}

// 結尾括號限定詞（愛管侍（雄性）、Indeedee (Female)）：任何難度都可省略。無限定詞回 null。
export function stripQualifier(name) {
  const m = /^(.*\S)\s*[（(][^）)]+[）)]$/.exec(name);
  return m ? m[1] : null;
}

// Mega 題可接受的替代寫法：前綴已在提示裡給了，可省略；結尾的 X/Y/Z 仍須打（區分 X 與 Y）。
export function megaForms(q, lang) {
  const l = normLang(lang);
  const pre = megaPrefixFor(q, l);
  if (!pre) return [];
  const full = targetName(q, l);
  const noPre = full.slice(pre.length).trim();
  return noPre && noPre !== full ? [noPre] : [];
}
