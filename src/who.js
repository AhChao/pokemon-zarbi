// 「我是誰」共用純邏輯：地區前綴判斷與提示字串產生。被 quiz / master / builder 三個畫面共用。
// 名字規則（目標名、地區前綴）在 who-lang.js；這裡只負責把它排成提示。
import { esc } from './ui.js';
import { getLang } from './i18n.js';
import { regionPrefixFor, megaPrefixFor, stripQualifier, targetName, normLang } from './who-lang.js';

export function regionPrefixOf(q, lang = getLang()) {
  return regionPrefixFor(q, lang);
}

// 我是誰提示：veryeasy/easy 露第一個字（母）、其餘 ○；normal 全 ○；hard 無提示。
// 地區形態：前綴（阿羅拉/洗翠、Alolan/Hisuian…）整段直接顯示，提示套用在前綴後的本體名。
// 英文：空白顯示成較寬的間隔、標點（-、'、.、:）照原樣露出（比對時本來就略過），字母才用 ○。
export function whoHint(q, difficulty, lang = getLang()) {
  const l = normLang(lang);
  // 困難沒有字數提示，但地區／Mega 前綴照樣露出（前綴不用打，也讓玩家知道這題是哪個形態）。
  if (difficulty === 'hard') { const hp = regionPrefixFor(q, l) || megaPrefixFor(q, l); return hp ? `<strong>${esc(hp)}</strong>` : ''; }
  const full = targetName(q, l);
  const prefix = regionPrefixFor(q, l) || megaPrefixFor(q, l);
  const lead = prefix ? `<strong>${esc(prefix)}</strong> ` : '';
  // 圈圈只算「需要打」的部分：前綴已露出，結尾括號限定詞可省略，兩者都不計入。
  const afterPrefix = (prefix ? full.slice(prefix.length) : full).trim();
  const rest = stripQualifier(afterPrefix) || afterPrefix;
  const chars = Array.from(rest);
  const reveal = difficulty === 'veryeasy' || difficulty === 'easy';
  if (!reveal && difficulty !== 'normal') return '';
  const cell = (c, i) => {
    if (l === 'en') {
      if (/\s/.test(c)) return '&emsp;';
      if (!/[A-Za-z0-9]/.test(c)) return esc(c);
    }
    return reveal && i === 0 ? `<strong>${esc(c)}</strong>` : '○';
  };
  return lead + chars.map(cell).join(' ');
}
