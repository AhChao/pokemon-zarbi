import { formName } from '../scripts/formname.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { whoAnswerCorrect, whoCharScore, whoBaseName, normalizeFor } from '../src/quiz.js';
import { normalizeNameEn, regionPrefixFor } from '../src/who-lang.js';

const Q = (key, nameZh, nameEn) => ({ key, nameZh, nameEn });
const nidoF = Q('nidoran-f', '尼多蘭', 'Nidoran♀');
const nidoM = Q('nidoran-m', '尼多朗', 'Nidoran♂');
const flabebe = Q('flabebe', '花蓓蓓', 'Flabébé');
const mrmime = Q('mr-mime', '魔牆人偶', 'Mr. Mime');
const typeNull = Q('type-null', '屬性：空', 'Type: Null');
const hooh = Q('ho-oh', '鳳王', 'Ho-Oh');
const farfetch = Q('farfetchd', '大蔥鴨', 'Farfetch’d');
const tauros = Q('tauros-paldea-aqua', '帕底亞肯泰羅（水)', 'Paldean Tauros (Aqua Breed)');
const alolaVulpix = Q('vulpix-alola', '阿羅拉六尾', 'Alolan Vulpix');
const mega = Q('charizard-mega-x', '超級噴火龍X', 'Mega Charizard X');

test('英文作答：重音、性別符號、標點、空白、大小寫都不影響', () => {
  assert.equal(whoAnswerCorrect(flabebe, 'flabebe', 'hard', 'en'), true);
  assert.equal(whoAnswerCorrect(flabebe, 'FLABÉBÉ', 'hard', 'en'), true);
  assert.equal(whoAnswerCorrect(nidoF, 'nidoran f', 'hard', 'en'), true);
  assert.equal(whoAnswerCorrect(nidoF, 'Nidoran♀', 'hard', 'en'), true);
  assert.equal(whoAnswerCorrect(nidoF, 'nidoran m', 'hard', 'en'), false);
  assert.equal(whoAnswerCorrect(nidoM, 'nidoranm', 'hard', 'en'), true);
  assert.equal(whoAnswerCorrect(mrmime, 'mr mime', 'hard', 'en'), true);
  assert.equal(whoAnswerCorrect(mrmime, 'mrmime', 'hard', 'en'), true);
  assert.equal(whoAnswerCorrect(typeNull, 'type null', 'hard', 'en'), true);
  assert.equal(whoAnswerCorrect(hooh, 'ho oh', 'hard', 'en'), true);
  assert.equal(whoAnswerCorrect(farfetch, "farfetch'd", 'hard', 'en'), true);
  assert.equal(whoAnswerCorrect(tauros, 'paldean tauros aqua breed', 'hard', 'en'), true);
  assert.equal(whoAnswerCorrect(mega, 'mega charizard x', 'hard', 'en'), true);
});

test('作答語言分離：中文作答不收英文名、英文作答不收中文名', () => {
  assert.equal(whoAnswerCorrect(mrmime, 'Mr. Mime', 'hard', 'zh'), false);
  assert.equal(whoAnswerCorrect(mrmime, '魔牆人偶', 'hard', 'zh'), true);
  assert.equal(whoAnswerCorrect(mrmime, '魔牆人偶', 'hard', 'en'), false);
  assert.equal(whoAnswerCorrect(mrmime, '', 'hard', 'en'), false);
  // 未傳 lang ＝ 中文（舊呼叫端行為不變）
  assert.equal(whoAnswerCorrect(mrmime, '魔牆人偶', 'hard'), true);
});

test('地區形態：任何難度都可省略地區名（英文 Alolan / 中文 阿羅拉）', () => {
  assert.equal(whoBaseName(alolaVulpix, 'en'), 'Vulpix');
  assert.equal(whoBaseName(alolaVulpix, 'zh'), '六尾');
  assert.equal(whoBaseName(mrmime, 'en'), null);
  assert.equal(whoAnswerCorrect(alolaVulpix, 'vulpix', 'easy', 'en'), true);
  assert.equal(whoAnswerCorrect(alolaVulpix, 'alolan vulpix', 'easy', 'en'), true);
  assert.equal(whoAnswerCorrect(alolaVulpix, 'vulpix', 'normal', 'en'), true);
  assert.equal(whoAnswerCorrect(alolaVulpix, '六尾', 'veryeasy', 'zh'), true);
  assert.equal(regionPrefixFor(alolaVulpix, 'en'), 'Alolan');
  assert.equal(regionPrefixFor(alolaVulpix, 'zh'), '阿羅拉');
});

test('同列多形態（Indeedee／Toxtricity）：括號限定詞任何難度可省略（2026-10 Steven 裁決，原本只有提示難度）', () => {
  const ind = Q('indeedee-male', '愛管侍（雄性）', 'Indeedee (Male)');
  const tox = Q('toxtricity-low-key', '顫弦蠑螈（低調）', 'Toxtricity (Low Key)');
  assert.equal(whoBaseName(ind, 'zh'), '愛管侍');
  assert.equal(whoBaseName(tox, 'en'), 'Toxtricity');
  assert.equal(whoAnswerCorrect(ind, '愛管侍', 'easy', 'zh'), true);
  assert.equal(whoAnswerCorrect(ind, '愛管侍雄性', 'normal', 'zh'), true);
  assert.equal(whoAnswerCorrect(ind, '愛管侍', 'normal', 'zh'), true);
  assert.equal(whoAnswerCorrect(tox, 'toxtricity', 'veryeasy', 'en'), true);
  assert.equal(whoAnswerCorrect(tox, 'toxtricity low key', 'hard', 'en'), true);
  // 帶地區前綴的 Tauros：地區前綴仍只有提示難度可省，括號限定詞任何難度可省
  const tau = Q('tauros-paldea-aqua-breed', '帕底亞肯泰羅（流水種）', 'Paldean Tauros (Aqua Breed)');
  assert.equal(whoBaseName(tau, 'zh'), '肯泰羅（流水種）');
  assert.equal(whoAnswerCorrect(tau, '肯泰羅', 'normal', 'zh'), true);
  assert.equal(whoAnswerCorrect(tau, '肯泰羅', 'hard', 'zh'), true);
});

test('按字計分（英文）：依字母子序列、每字 10/長度、全對 10 分', () => {
  const q = Q('pikachu', '皮卡丘', 'Pikachu');
  assert.equal(whoCharScore(q, 'pikachu', 'en'), 10);
  assert.ok(Math.abs(whoCharScore(q, 'pika', 'en') - 40 / 7) < 1e-9);
  assert.equal(whoCharScore(q, '皮卡丘', 'en'), 0);
  assert.equal(whoCharScore(q, '皮卡丘', 'zh'), 10);
});

test('normalizeFor 與 normalizeNameEn', () => {
  assert.equal(normalizeNameEn('Flabébé'), 'flabebe');
  assert.equal(normalizeNameEn('Ｍｒ．Ｍｉｍｅ'), 'mrmime');
  assert.equal(normalizeFor('Flabébé', 'zh'), 'flabebe'); // 中文正規化也折疊重音（搜尋用）
  assert.equal(normalizeFor('3D龍', 'zh'), '3d龍');
});

test('尼多朗：性別符號可省略，也可打 m / f', async () => {
  const { whoAnswerCorrect } = await import('../src/quiz.js');
  const q = { key: 'nidoran-m', nameEn: 'Nidoran♂', nameZh: '尼多朗' };
  for (const a of ['nidoran', 'Nidoran♂', 'nidoranm', 'NIDORAN']) assert.equal(whoAnswerCorrect(q, a, 'normal', 'en'), true, a);
  assert.equal(whoAnswerCorrect(q, 'nidorina', 'normal', 'en'), false);
});

test('Mega：前綴與結尾 X/Y 可省略，困難難度提示露出前綴', async () => {
  const { whoHint } = await import('../src/who.js');
  const en = { key: 'charizard-mega-x', mega: true, nameEn: 'Mega Charizard X', nameZh: '超級噴火龍X' };
  for (const a of ['Mega Charizard X', 'charizard x']) assert.equal(whoAnswerCorrect(en, a, 'hard', 'en'), true, a);
  for (const a of ['mega charizard', 'Charizard', 'Mega Charizard Y']) assert.equal(whoAnswerCorrect(en, a, 'hard', 'en'), false, a);
  for (const a of ['超級噴火龍X', '噴火龍X']) assert.equal(whoAnswerCorrect(en, a, 'hard', 'zh'), true, a);
  for (const a of ['超級噴火龍', '噴火龍', '超級噴火龍Y']) assert.equal(whoAnswerCorrect(en, a, 'hard', 'zh'), false, a);
  assert.equal(whoAnswerCorrect(en, 'Charmander', 'hard', 'en'), false);
  assert.equal(whoCharScore(en, 'charizard x', 'en'), 10);
  assert.match(whoHint(en, 'hard', 'en'), /Mega/);
  assert.match(whoHint(en, 'hard', 'zh'), /超級/);
  assert.equal(whoHint({ key: 'x', nameEn: 'X' }, 'hard', 'en'), '');
});

test('全形冒號：屬性：空 可不打冒號', () => {
  assert.equal(whoAnswerCorrect({ nameZh: '屬性：空', nameEn: 'Type: Null' }, '屬性空', 'normal', 'zh'), true);
  assert.equal(whoAnswerCorrect({ nameZh: '屬性：空', nameEn: 'Type: Null' }, '屬性:空', 'normal', 'zh'), true);
});

test('羅馬數字字元 Ⅱ 與 2 等義（中英文作答皆然）', () => {
  const q = { nameZh: '多邊獸Ⅱ', nameEn: 'Porygon2' };
  for (const a of ['多邊獸2', '多邊獸Ⅱ', '多邊獸２']) assert.equal(whoAnswerCorrect(q, a, 'normal', 'zh'), true, a);
  for (const a of ['porygon2', 'PorygonⅡ', 'Porygon２']) assert.equal(whoAnswerCorrect(q, a, 'normal', 'en'), true, a);
});

test('括號限定詞任何難度都可省略（中英文）', () => {
  const a = { key: 'meowstic-male', nameZh: '喵幽（雄性）', nameEn: 'Meowstic (Male)' };
  const t = { key: 'tauros-paldea-aqua-breed', nameZh: '帕底亞肯泰羅（流水種）', nameEn: 'Paldean Tauros (Aqua Breed)' };
  for (const d of ['hard', 'normal', 'easy']) {
    assert.equal(whoAnswerCorrect(a, '喵幽', d, 'zh'), true, d);
    assert.equal(whoAnswerCorrect(a, 'meowstic', d, 'en'), true, d);
    assert.equal(whoAnswerCorrect(t, '帕底亞肯泰羅', d, 'zh'), true, d);
    assert.equal(whoAnswerCorrect(t, 'paldean tauros', d, 'en'), true, d);
  }
  assert.equal(whoAnswerCorrect(t, 'tauros', 'hard', 'en'), true);
});

test('地區前綴：提示一律露出且不用打；圈圈不計前綴與括號限定詞', async () => {
  const { whoHint } = await import('../src/who.js');
  const v = { key: 'vulpix-alola', nameZh: '阿羅拉六尾', nameEn: 'Alolan Vulpix' };
  for (const d of ['veryeasy', 'easy', 'normal', 'hard']) {
    assert.match(whoHint(v, d, 'zh'), /阿羅拉/, d);
    assert.equal(whoAnswerCorrect(v, '六尾', d, 'zh'), true, d);
    assert.equal(whoAnswerCorrect(v, 'vulpix', d, 'en'), true, d);
  }
  assert.equal((whoHint(v, 'normal', 'zh').match(/○/g) || []).length, 2);
  assert.equal(whoHint(v, 'hard', 'zh').includes('○'), false);
  const ind = { key: 'indeedee-male', nameZh: '愛管侍（雄性）', nameEn: 'Indeedee (Male)' };
  assert.equal((whoHint(ind, 'normal', 'zh').match(/○/g) || []).length, 3);
});

test('米立龍：三種姿勢的 Mega 有各自的名字，作答時姿勢可省略', () => {
  assert.deepEqual(formName('tatsugiri-droopy-mega', '米立龍', 'Tatsugiri'), { zh: '超級米立龍（下垂）', en: 'Mega Tatsugiri (Droopy)', mega: true });
  assert.deepEqual(formName('charizard-mega-x', '噴火龍', 'Charizard'), { zh: '超級噴火龍X', en: 'Mega Charizard X', mega: true });
  const q = { key: 'tatsugiri-droopy-mega', nameZh: '超級米立龍（下垂）', nameEn: 'Mega Tatsugiri (Droopy)', mega: true };
  for (const a of ['米立龍', '超級米立龍', '超級米立龍（下垂）']) assert.equal(whoAnswerCorrect(q, a, 'hard', 'zh'), true, a);
  for (const a of ['tatsugiri', 'Mega Tatsugiri']) assert.equal(whoAnswerCorrect(q, a, 'hard', 'en'), true, a);
});
