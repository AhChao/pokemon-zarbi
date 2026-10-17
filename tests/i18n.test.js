import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { AREAS, DICT } from '../src/i18n/dicts.js';
import { t, tIn, setLang, getLang } from '../src/i18n.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CJK = /[一-鿿]/;

test('字典：zh / en key 完全對稱（每個 area 兩邊都有同一批 key）', () => {
  const diffs = [];
  for (const a of AREAS) {
    const zh = new Set(Object.keys(a.zh)), en = new Set(Object.keys(a.en));
    for (const k of zh) if (!en.has(k)) diffs.push(`${a.name}: en 缺 ${k}`);
    for (const k of en) if (!zh.has(k)) diffs.push(`${a.name}: zh 缺 ${k}`);
  }
  assert.deepEqual(diffs, []);
});

test('字典：en 值不得含中日文字、不得為空', () => {
  const bad = Object.entries(DICT.en).filter(([, v]) => typeof v !== 'string' || !v.trim() || CJK.test(v)).map(([k]) => k);
  assert.deepEqual(bad, []);
});

test('字典：{var} 佔位符 zh / en 一致', () => {
  const vars = (s) => (s.match(/\{\w+\}/g) || []).sort().join(',');
  const bad = Object.keys(DICT.zh).filter((k) => DICT.en[k] !== undefined && vars(DICT.zh[k]) !== vars(DICT.en[k]));
  assert.deepEqual(bad, []);
});

test('t / tIn：變數代入、缺字退回 key、tIn 不改目前語言', () => {
  assert.equal(getLang(), 'zh');
  assert.equal(t('no.such.key'), 'no.such.key');
  const k = 'doku.trap.progress';
  assert.equal(tIn('en', k, { n: 3, ok: 2 }), DICT.en[k].replaceAll('{n}', '3').replaceAll('{ok}', '2'));
  assert.equal(getLang(), 'zh');
});

test('setLang 只接受 zh / en', () => {
  setLang('fr');
  assert.equal(getLang(), 'zh');
});

// 畫面層不准再寫死中文字面值：所有使用者看得到的字都走 t() / pokeName / typeName。
// （註解與 data 不算；以「非註解行含中日文字」為準。豁免表要有理由。）
const EXEMPT = new Set([
  // 檔名: 理由
]);
test('畫面與 UI 模組不含寫死的中文字面值（註解除外）', () => {
  const files = [
    ...readdirSync(join(ROOT, 'src', 'views')).map((f) => join('src', 'views', f)),
    'src/app.js', 'src/core.js', 'src/ui.js', 'src/pool.js', 'src/state.js', 'src/history.js',
  ].filter((f) => !EXEMPT.has(f));
  const hits = [];
  for (const f of files) {
    readFileSync(join(ROOT, f), 'utf8').split('\n').forEach((line, i) => {
      const code = line.replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, '');
      if (CJK.test(code)) hits.push(`${f}:${i + 1}: ${line.trim().slice(0, 60)}`);
    });
  }
  assert.deepEqual(hits, [], `仍有寫死的中文字面值（請改走 t()）：\n${hits.join('\n')}`);
});
