// 語言切換 UI：頂欄切換鈕、靜態頁面外殼（title / meta / footer / data-i18n）的文字套用。
// 切換語言 → 存偏好（i18n.js）→ 重套靜態文字 → 呼叫 rerender 重繪目前畫面。
import { getLang, setLang, onLangChange, syncHtmlLang, t, LANGS } from './i18n.js';

// 切換鈕顯示「按下後會變成的語言」的自稱，不翻譯。
const TOGGLE_LABEL = { zh: 'EN', en: '中文' };
const LOCKED_HASHES = new Set(['#/quiz']); // 作答中鎖語言：判定語言在開測時就定了，中途換會對不上

function paintStatic() {
  syncHtmlLang();
  document.title = t('app.title');
  const meta = document.querySelector('meta[name="description"]');
  if (meta) meta.setAttribute('content', t('meta.description'));
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
}

function paintToggle(btn) {
  const locked = LOCKED_HASHES.has(location.hash);
  btn.textContent = TOGGLE_LABEL[getLang()];
  const label = locked ? t('lang.toggle.locked') : t('lang.toggle.aria');
  btn.setAttribute('aria-label', label);
  btn.title = label;
  btn.disabled = locked;
}

export function initLang(rerender) {
  const btn = document.querySelector('[data-lang-toggle]');
  paintStatic();
  if (btn) {
    paintToggle(btn);
    btn.onclick = () => {
      if (btn.disabled) return;
      setLang(LANGS[(LANGS.indexOf(getLang()) + 1) % LANGS.length]);
    };
    window.addEventListener('hashchange', () => paintToggle(btn));
  }
  onLangChange(() => {
    paintStatic();
    if (btn) paintToggle(btn);
    rerender();
  });
}
