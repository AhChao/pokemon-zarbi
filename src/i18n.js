// 極簡 i18n：字典 + t() 取字串。語言 zh / en；偏好存 localStorage，預設跟瀏覽器語言。
// 字典分 area 檔放在 src/i18n/{zh,en}/*.js，彙整於 i18n/dicts.js。
import { TYPE_META } from './data/typechart.js';
import { DICT } from './i18n/dicts.js';

export const LANGS = ['zh', 'en'];
export const DEFAULT_LANG = 'zh';
const LANG_KEY = 'poke-quest.lang';

// 偏好：已存的選擇 > 瀏覽器語言（zh* → zh，其餘 → en）> 預設。非瀏覽器環境（node 測試）固定預設。
function detectLang() {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (LANGS.includes(saved)) return saved;
  } catch { /* 讀不到就往下 */ }
  if (typeof navigator !== 'undefined' && navigator.language) {
    return /^zh/i.test(navigator.language) ? 'zh' : 'en';
  }
  return DEFAULT_LANG;
}

let lang = detectLang();
const listeners = new Set();

export function getLang() { return lang; }

// 切換語言：存偏好、同步 <html lang>、通知訂閱者（畫面重繪）。
export function setLang(l) {
  if (!LANGS.includes(l) || l === lang) return;
  lang = l;
  try { localStorage.setItem(LANG_KEY, l); } catch { /* 存不了只在本次有效 */ }
  syncHtmlLang();
  for (const fn of listeners) fn(l);
}
export function onLangChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export const HTML_LANG = { zh: 'zh-Hant', en: 'en' };
export function syncHtmlLang() {
  if (typeof document !== 'undefined') document.documentElement.lang = HTML_LANG[lang];
}

// 缺字時退回中文、再退回 key 本身（測試會擋缺字，這只是執行期的保險）。
export function t(key, vars) {
  let s = (DICT[lang] && DICT[lang][key]) ?? DICT.zh[key] ?? key;
  if (vars) {
    for (const k of Object.keys(vars)) s = s.replaceAll(`{${k}}`, String(vars[k]));
  }
  return s;
}

// 指定語言取字（碼的對手語言標示、歷史紀錄用紀錄當時的語言等情境）。
export function tIn(l, key, vars) {
  const prev = lang; lang = LANGS.includes(l) ? l : DEFAULT_LANG;
  try { return t(key, vars); } finally { lang = prev; }
}

// 屬性在地化名稱。
export function typeName(typeKey) {
  const meta = TYPE_META[typeKey];
  if (!meta) return typeKey;
  return lang === 'en' ? meta.en : meta.zh;
}
