import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ciede2000, colorScore, hexToRgb, hsvToRgb, regionMask, rgbToHex, rgbToLab } from '../src/color.js';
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

test('遮色區：同色系含陰影被遮，其他顏色、灰階與透明不遮', () => {
  const px = ['f2d06b', '8a7030', '3060c0', '808080', 'f2d06b'];
  const data = new Uint8ClampedArray(px.flatMap((h, i) => [...hexToRgb(h), i === 4 ? 0 : 255]));
  assert.deepEqual([...regionMask(data, 5, 1, 'f2d06b')], [1, 1, 0, 0, 0]);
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
