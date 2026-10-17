// 寶可夢顯示名：依介面語言取中文或英文。所有「把名字秀給使用者看」的地方都走這裡，不要直接讀 nameZh。
import { getLang } from './i18n.js';

export function pokeName(p, lang = getLang()) {
  if (!p) return '';
  return (lang === 'en' ? p.nameEn : p.nameZh) || p.nameZh || p.nameEn || '';
}
