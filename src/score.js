// 計分相關純函式：計分方式選項、按字百分制、由結果取百分比、顯示格式化。
// 不碰 DOM / 模組狀態，data-in/data-out，可單獨用 node --test 測。
import { colorScore } from './color.js';
import { scoreQuizChar } from './quiz.js';

// 計分方式（單選）：不計分（只顯示對幾題）／正常計分（對/錯換算 100 分）；
// 我是誰多一個按字計分（逐字部分分、換算 100）。
// 猜猜顏色固定依接近程度給分，沒有其他選項。
export function scoreModesFor(mode) {
  if (mode === 'color') return ['color'];
  return mode === 'who' ? ['count', 'normal', 'char'] : ['count', 'normal'];
}

// 把計分方式收斂成該模式允許的值（不合的退回該模式第一個）。
export function normScoreMode(mode, sm) {
  const modes = scoreModesFor(mode);
  return modes.includes(sm) ? sm : modes[0];
}
// score 欄本身就是百分制（而非答對題數）的計分方式。
export const isPctScore = (sm) => sm === 'char' || sm === 'color';

// 猜猜顏色總分：各題 0..100 的平均，取到成績碼存得下的兩位小數（否則同分會被判成輸贏）。
export function colorPct(quiz, answers) {
  const sum = quiz.questions.reduce((s, q, i) => s + colorScore(q.color, answers[i]), 0);
  return Math.round((sum / quiz.count) * 100) / 100;
}

// 按字計分專用百分制（0..100）。
export function charPct(quiz, answers, lang) {
  return (scoreQuizChar(quiz, answers, lang) / (quiz.count * 10)) * 100;
}

// 由（已解碼/歷史）結果取百分制，供比較與配色：按字計分 score 已是百分制；正常＝答對/題數×100。
export function pctOf({ charScore, score, total }) {
  if (charScore) return score;
  return total ? (score / total) * 100 : 0;
}

// 顯示：最多兩位小數、去尾零（70 / 75.5 / 66.67）。
export const fmtPct = (v) => String(Math.round(v * 100) / 100);
