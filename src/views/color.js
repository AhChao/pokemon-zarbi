// 猜猜顏色：遮色立繪（canvas）+ 調色盤 + 揭曉對照。換題與存答案由 quiz.js 負責（onAnswer 交出 hex）。
import { colorHints, colorScore, hsvToRgb, regionMask, rgbToHex } from '../color.js';
import { t } from '../i18n.js';
import { pokeName } from '../names.js';
import { COLOR_GOOD } from '../quiz.js';
import { clamp, el, esc } from '../ui.js';

const STRIPE = 20; // 斜紋寬（立繪像素）
const STRIPE_RGB = [[112, 114, 126], [255, 255, 255]]; // 中性灰白、對比拉高，一眼看出問的是哪裡
const FADE = 0.45;  // 困難模式：其他部位的灰階淡化，和斜紋分得開
const START = { h: 200, s: 0.5, v: 0.75 }; // 調色盤起點；每題相同，不暗示答案

// 載入立繪並切出遮色區 → paint(canvas, hex)；hex 為 null 時畫斜紋。
function loadArt(q, gray) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous'; // 要讀像素
    img.onerror = () => reject(new Error('image load failed'));
    img.onload = () => {
      try {
        const w = img.naturalWidth, h = img.naturalHeight;
        const cv = Object.assign(document.createElement('canvas'), { width: w, height: h });
        const ctx = cv.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);
        const base = ctx.getImageData(0, 0, w, h), d = base.data;
        const mask = regionMask(d, w, h, q.color);
        if (gray) {
          for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = Math.round(255 - (255 - (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2])) * FADE);
        }
        const paint = (canvas, rgb) => {
          canvas.width = w; canvas.height = h;
          for (let i = 0; i < mask.length; i++) {
            if (!mask[i]) continue;
            const c = rgb || STRIPE_RGB[Math.floor(((i % w) + Math.floor(i / w)) / STRIPE) % 2];
            d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2];
          }
          canvas.getContext('2d').putImageData(base, 0, 0);
        };
        resolve(paint);
      } catch (e) { reject(e); }
    };
    img.src = q.image;
  });
}

// 拖曳 + 方向鍵；onMove 收到 0..1 的相對位置，onKey 收到方向增量。
function draggable(node, onMove, onKey) {
  const at = (e) => {
    const r = node.getBoundingClientRect();
    onMove(clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1));
  };
  node.addEventListener('pointerdown', (e) => { node.setPointerCapture(e.pointerId); at(e); });
  node.addEventListener('pointermove', (e) => { if (node.hasPointerCapture(e.pointerId)) at(e); });
  node.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!step) return;
    e.preventDefault();
    onKey(step[0], step[1], e.shiftKey ? 10 : 1);
  });
}

export function mountColor(node, q, difficulty, onAnswer) {
  const body = node.querySelector('[data-qbody]');
  const name = pokeName(q);
  body.innerHTML = `
    <p class="q-prompt color-prompt">${esc(t('v.color.prompt', { name }))}</p>
    <div class="color-stage">
      <figure class="color-art">
        <canvas role="img" aria-label="${esc(name)}"></canvas>
        <span class="who-spinner" aria-hidden="true"></span>
      </figure>
    </div>
    <p class="color-fail" hidden>${esc(t('v.color.loadFail'))} <button class="linklike" data-act="color-retry">${esc(t('v.color.retry'))}</button></p>
    <div class="color-picker">
      <div class="color-pad" tabindex="0" role="slider" aria-label="${esc(t('v.color.pad'))}"><span class="color-knob"></span></div>
      <div class="color-hue" tabindex="0" role="slider" aria-valuemin="0" aria-valuemax="359" aria-label="${esc(t('v.color.hue'))}"><span class="color-knob"></span></div>
      <div class="color-send">
        <span class="color-now" aria-hidden="true"></span>
        <button class="btn btn--accent" data-act="color-submit" disabled>${esc(t('v.color.pickFirst'))}</button>
      </div>
    </div>`;
  const $ = (s) => body.querySelector(s);
  const canvas = $('.color-art canvas'), pad = $('.color-pad'), hue = $('.color-hue'), now = $('.color-now'), submit = $('[data-act="color-submit"]');
  const c = { ...START };
  let paint = null, picked = false, done = false, queued = false;

  const repaint = () => {
    if (!paint || queued || done) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; if (!done) paint(canvas, picked ? hsvToRgb(c.h, c.s, c.v) : null); });
  };
  const sync = () => {
    const rgb = `rgb(${hsvToRgb(c.h, c.s, c.v).join(',')})`;
    pad.style.setProperty('--hue', `rgb(${hsvToRgb(c.h, 1, 1).join(',')})`);
    pad.firstElementChild.style.cssText = `left:${c.s * 100}%;top:${(1 - c.v) * 100}%;background:${rgb}`;
    hue.firstElementChild.style.cssText = `left:${(c.h / 359) * 100}%;top:50%;background:rgb(${hsvToRgb(c.h, 1, 1).join(',')})`;
    const s = Math.round(c.s * 100), v = Math.round(c.v * 100);
    pad.setAttribute('aria-valuenow', s);
    pad.setAttribute('aria-valuetext', t('v.color.padValue', { s, v }));
    hue.setAttribute('aria-valuenow', Math.round(c.h));
    if (picked) { now.style.background = rgb; now.classList.add('is-set'); submit.disabled = false; submit.textContent = t('v.color.submit'); }
    repaint();
  };
  const set = (next) => { if (done) return; Object.assign(c, next); picked = true; sync(); };
  draggable(pad, (x, y) => set({ s: x, v: 1 - y }), (dx, dy, k) => set({ s: clamp(c.s + dx * k / 100, 0, 1), v: clamp(c.v + dy * k / 100, 0, 1) }));
  draggable(hue, (x) => set({ h: x * 359 }), (dx, dy, k) => set({ h: (c.h + (dx + dy) * k + 360) % 360 }));

  const load = () => {
    body.classList.add('who-loading');
    $('.color-fail').hidden = true;
    loadArt(q, difficulty === 'hard')
      .then((p) => { paint = p; repaint(); }, () => { $('.color-fail').hidden = false; })
      .finally(() => body.classList.remove('who-loading'));
  };
  $('[data-act="color-retry"]').onclick = load;

  submit.onclick = () => {
    if (done || !picked) return;
    done = true;
    const rgb = hsvToRgb(c.h, c.s, c.v), hex = rgbToHex(rgb);
    if (paint) paint(canvas, rgb);
    reveal(node, q, hex);
    onAnswer(hex);
  };
  sync();
  load();
}

// 評語：差在哪個方向（太淺／太灰／偏黃…），看了下次知道往哪調。
function hintText(q, hex) {
  const hints = colorHints(q.color, hex);
  if (!hints.length) return t('v.color.hint.same');
  const hueText = (h) => t(`v.color.hueName.${h}`);
  return hints.map((h) => (h.kind === 'family'
    ? t('v.color.hint.family', { from: hueText(h.from), to: hueText(h.to) })
    : t(`v.color.hint.${h.kind}.${h.strong ? 'strong' : 'weak'}`, h.hue ? { hue: hueText(h.hue) } : undefined))).join(t('v.color.hint.sep'));
}

// 揭曉：左邊玩家上的色、右邊原圖，調色盤收起、換成分數。
function reveal(node, q, hex) {
  const cap = (label, color) => `<figcaption><i style="background:#${color}"></i>${esc(label)}</figcaption>`;
  const mine = node.querySelector('.color-art');
  mine.insertAdjacentHTML('beforeend', cap(t('v.color.yours'), hex));
  mine.after(el(`<figure class="color-art"><img alt="" crossorigin="anonymous" src="${esc(q.image)}" />${cap(t('v.color.answer'), q.color)}</figure>`));
  node.querySelector('.color-stage').classList.add('is-revealed');
  node.querySelector('.color-picker').remove();
  const score = colorScore(q.color, hex);
  const fb = node.querySelector('.feedback');
  fb.textContent = t('v.color.score', { score });
  fb.classList.add('color-score');
  fb.after(el(`<p class="color-hint">${esc(hintText(q, hex))}</p>`));
  if (score >= COLOR_GOOD) fb.classList.add('feedback--good');
  else if (score < 50) fb.classList.add('feedback--bad');
}
