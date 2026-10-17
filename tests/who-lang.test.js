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

test('地區形態：提示難度可省略地區名（英文 Alolan / 中文 阿羅拉），其他難度需完整名', () => {
  assert.equal(whoBaseName(alolaVulpix, 'en'), 'Vulpix');
  assert.equal(whoBaseName(alolaVulpix, 'zh'), '六尾');
  assert.equal(whoBaseName(mrmime, 'en'), null);
  assert.equal(whoAnswerCorrect(alolaVulpix, 'vulpix', 'easy', 'en'), true);
  assert.equal(whoAnswerCorrect(alolaVulpix, 'alolan vulpix', 'easy', 'en'), true);
  assert.equal(whoAnswerCorrect(alolaVulpix, 'vulpix', 'normal', 'en'), false);
  assert.equal(whoAnswerCorrect(alolaVulpix, '六尾', 'veryeasy', 'zh'), true);
  assert.equal(regionPrefixFor(alolaVulpix, 'en'), 'Alolan');
  assert.equal(regionPrefixFor(alolaVulpix, 'zh'), '阿羅拉');
});

test('同列多形態（Indeedee／Toxtricity）：提示難度可省略括號限定詞，其他難度需完整', () => {
  const ind = Q('indeedee-male', '愛管侍（雄性）', 'Indeedee (Male)');
  const tox = Q('toxtricity-low-key', '顫弦蠑螈（低調）', 'Toxtricity (Low Key)');
  assert.equal(whoBaseName(ind, 'zh'), '愛管侍');
  assert.equal(whoBaseName(tox, 'en'), 'Toxtricity');
  assert.equal(whoAnswerCorrect(ind, '愛管侍', 'easy', 'zh'), true);
  assert.equal(whoAnswerCorrect(ind, '愛管侍雄性', 'normal', 'zh'), true);
  assert.equal(whoAnswerCorrect(ind, '愛管侍', 'normal', 'zh'), false);
  assert.equal(whoAnswerCorrect(tox, 'toxtricity', 'veryeasy', 'en'), true);
  assert.equal(whoAnswerCorrect(tox, 'toxtricity low key', 'hard', 'en'), true);
  // 帶地區前綴的 Tauros 行為不變：仍需 breed
  const tau = Q('tauros-paldea-aqua-breed', '帕底亞肯泰羅（流水種）', 'Paldean Tauros (Aqua Breed)');
  assert.equal(whoBaseName(tau, 'zh'), '肯泰羅（流水種）');
  assert.equal(whoAnswerCorrect(tau, '肯泰羅', 'easy', 'zh'), false);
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
