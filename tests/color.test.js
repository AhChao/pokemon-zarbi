import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ciede2000, colorHints, colorScore, hexToRgb, hsvToRgb, regionMask, rgbToHex, rgbToLab } from '../src/color.js';
import { colorPool, colorPoolKeys, buildQuiz } from '../src/pool.js';
import { generateColorQuiz } from '../src/quiz.js';
import { colorPct, normScoreMode, scoreModesFor } from '../src/score.js';
import { decodeResult, encodeResult } from '../src/share.js';
import { DATA } from '../src/state.js';

const load = (f) => JSON.parse(readFileSync(new URL(`../src/data/${f}`, import.meta.url), 'utf8'));
DATA.nationalDex = load('dex-national.json');
DATA.pokedex = load('pokedex.json');
DATA.seasonsData = load('seasons.json');
DATA.colors = load('colors.json');

test('CIEDE2000 符合 Sharma 2005 對照值', () => {
  const near = (a, b, want) => assert.ok(Math.abs(ciede2000(a, b) - want) < 1e-4, `${ciede2000(a, b)} vs ${want}`);
  near([50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425);
  near([50, 2.5, 0], [73, 25, -18], 27.1492);
  near([50, 2.49, -0.001], [50, -2.49, 0.0011], 7.2195);
  near([2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514], 0.9082);
});

test('顏色轉換：hex 往返、HSV 六個主色、白與黑的 Lab', () => {
  assert.equal(rgbToHex(hexToRgb('#1a2B3c')), '1a2b3c');
  assert.equal(hexToRgb('nope'), null);
  assert.deepEqual([0, 60, 120, 180, 240, 300].map((h) => rgbToHex(hsvToRgb(h, 1, 1))), ['ff0000', 'ffff00', '00ff00', '00ffff', '0000ff', 'ff00ff']);
  assert.ok(Math.abs(rgbToLab(255, 255, 255)[0] - 100) < 0.01);
  assert.equal(rgbToLab(0, 0, 0)[0], 0);
});

test('計分：全中 100、越遠越低、沒作答 0、補色拿不到及格', () => {
  assert.equal(colorScore('f2d06b', 'f2d06b'), 100);
  const near = colorScore('f2d06b', 'f0c850'), far = colorScore('f2d06b', 'e08030'), opp = colorScore('f2d06b', '6b8df2');
  assert.ok(near > far && far > opp, `${near} ${far} ${opp}`);
  assert.ok(near >= 80 && opp < 40);
  assert.equal(colorScore('f2d06b', undefined), 0);
});

// 由色塊拼出測試圖：每塊 12×12，塊與塊之間隔 2px 黑線。
function blocks(hexes, rows = 12) {
  const w = hexes.length * 14, data = new Uint8ClampedArray(w * rows * 4);
  for (let y = 0; y < rows; y++) for (let x = 0; x < w; x++) {
    const h = x % 14 < 12 ? hexes[Math.floor(x / 14)] : '000000';
    data.set([...(typeof h === 'function' ? h(x % 14) : hexToRgb(h)), 255], (y * w + x) * 4);
  }
  return { data, w, h: rows };
}
const masked = (img, hex, k) => regionMask(img.data, img.w, img.h, hex)[6 * img.w + k * 14 + 6];

test('遮色區：同色塊遮、相近但不同的顏色不遮', () => {
  // 妙蛙種子：身體 / 球根；小火龍：肚子 / 火焰
  const bulba = blocks(['87bca3', '5e9f6b', '87bca3', '808080']);
  assert.deepEqual([0, 1, 2, 3].map((k) => masked(bulba, '87bca3', k)), [1, 0, 1, 0]);
  const chara = blocks(['f3e6cc', 'f8e060', 'e4a77c']);
  assert.deepEqual([0, 1, 2].map((k) => masked(chara, 'f3e6cc', k)), [1, 0, 0]);
});

test('遮色區：同一塊裡的漸層陰影跟著遮', () => {
  const img = blocks([(x) => hexToRgb('f2d06b').map((v) => v * (1 - Math.max(0, x - 6) * 0.07))]);
  const m = regionMask(img.data, img.w, img.h, 'f2d06b');
  assert.ok([2, 6, 9].every((x) => m[6 * img.w + x] === 1));
});

test('評語：方向正確、最多兩項、幾乎一樣時不囉嗦', () => {
  const kinds = (a, g) => colorHints(a, g).map((h) => h.kind);
  assert.deepEqual(colorHints('f2d06b', 'f2d06b'), []);
  assert.deepEqual(colorHints('f2d06b', 'f1cf6d'), []);
  assert.equal(kinds('6197ab', '1f5a6e')[0], 'dark');
  assert.equal(kinds('6197ab', 'a5dff5')[0], 'light');
  assert.ok(kinds('f2d06b', 'c8c0b0').includes('dull'));
  assert.ok(kinds('e9d7b2', 'ffc830').includes('vivid'));
  assert.deepEqual(colorHints('f2d06b', '3060f0')[0], { kind: 'family', from: 'yellow', to: 'blue' });
  const toward = (a, g) => colorHints(a, g).find((h) => h.kind === 'toward')?.hue;
  assert.equal(toward('e8964a', 'e8644a'), 'red');
  assert.equal(toward('e8964a', 'e8b84a'), 'yellow');
  // 色名對得上一般人的認知：耿鬼紫、皮卡丘黃、小火龍橘、水躍魚類的藍
  const family = (a) => colorHints(a, '40c040').concat(colorHints(a, 'c04040')).find((h) => h.kind === 'family').from;
  assert.deepEqual(['8a85ab', 'eed078', 'e4a77c', '5080c0'].map(family), ['purple', 'yellow', 'orange', 'blue']);
  assert.ok(colorHints('87bca3', '401060').length <= 2);
});

test('出題：同 seed 同題、不重複、普通不含 Mega、困難會含 Mega', () => {
  const pool = colorPool('all');
  const a = generateColorQuiz('s1', pool, 20, 'normal');
  assert.deepEqual(a, generateColorQuiz('s1', pool, 20, 'normal'));
  assert.equal(new Set(a.questions.map((q) => q.key)).size, 20);
  assert.ok(a.questions.every((q) => !q.mega && hexToRgb(q.color)));
  assert.ok(generateColorQuiz('s1', pool, 2000, 'hard').questions.some((q) => q.mega));
});

test('每個列出的範圍、兩種難度都出得滿 20 題', () => {
  const keys = colorPoolKeys();
  assert.ok(keys.includes('all') && keys.includes('g1') && keys.includes('g9'));
  for (const season of keys) for (const difficulty of ['normal', 'hard']) {
    assert.equal(buildQuiz({ mode: 'color', season, seed: 'x', total: 20, difficulty }).count, 20, `${season} ${difficulty}`);
  }
});

test('成績碼往返保留百分制分數；缺旗標或難度不合法就拒收', () => {
  const quiz = generateColorQuiz('s2', colorPool('g1'), 17, 'hard');
  const pct = colorPct(quiz, quiz.questions.map((q, i) => (i % 2 ? q.color : '808080')));
  const code = encodeResult({ mode: 'color', season: 'g1', seed: 's2', total: 17, score: pct, difficulty: 'hard' });
  assert.deepEqual(decodeResult(code), { mode: 'color', season: 'g1', seed: 's2', total: 17, score: pct, difficulty: 'hard', charScore: true });
  const raw = (s) => Buffer.from(s).toString('base64url');
  assert.equal(decodeResult(raw('2~c~g1~s2~10~5~n')), null);
  assert.equal(decodeResult(raw('2~c~g1~s2~10~500~e~C')), null);
});

test('計分方式：猜猜顏色只有接近度一種，不合的值會被收斂', () => {
  assert.deepEqual(scoreModesFor('color'), ['color']);
  assert.equal(normScoreMode('color', 'count'), 'color');
  assert.equal(normScoreMode('type', 'char'), 'count');
  assert.equal(normScoreMode('who', 'char'), 'char');
});
