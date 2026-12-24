// 成績碼：把「測驗類型 + 賽季 + seed + 題數 + 分數」編碼成可放進網址的短碼。
// 對方打開連結後，用同樣的類型/賽季/seed 還原同一份測驗來挑戰或一起測。
//
// v2 格式：2 ~ mode ~ season ~ seed ~ total ~ score [ ~ difficulty ] [ ~ flag ]
//   mode:       t = 屬性相剋, s = 種族值速度, w = 我是誰, k = 寶可夢數獨, c = 猜猜顏色
//               猜猜顏色的 season 同我是誰的池鍵、難度一律附、score 一律百分制（旗標固定 C）。
//               數獨 season 用 '-'、total 固定 9、score＝九格答對數；seed 即可重現整盤。
//   season:     速度測驗的賽季鍵（如 m-a / m-b）；我是誰的池鍵（all / g1..g9 / hisui / 賽季鍵）；屬性測驗用 '-'
//   total:      題數（10~20）。
//   score:      一般＝答對題數（0..total）；我是誰按字計分＝百分制 ×100 的整數（0..10000，保留兩位小數）。
//   difficulty: 速度測驗非 'all' 時、以及我是誰一律附加的難度欄（小寫 a/v/e/n/m/h）；屬性碼不附。
//   lang:       我是誰一律附加的作答語言欄 Lzh / Len（2 字元以上，和單字元的難度/旗標區分）；
//               缺欄（舊碼）視為 zh。舊版 client 不認得這欄會把整個碼判無效（已接受）。
//   flag:       計分制旗標（大寫，與小寫難度碼區分）：C=按字計分（我是誰）、O=全錯全對（通用）。
//               有旗標時 score 存百分制 ×100 的整數（0..10000）。
// v1 格式（1 ~ seed ~ total ~ score）仍可解，視為屬性相剋。

const VERSION = '2';
const SEP = '~';
const MODE_TO_CODE = { type: 't', speed: 's', who: 'w', doku: 'k', color: 'c' };
const CODE_TO_MODE = { t: 'type', s: 'speed', w: 'who', k: 'doku', c: 'color' };
const DIFF_TO_CODE = { all: 'a', veryeasy: 'v', easy: 'e', normal: 'n', medium: 'm', hard: 'h', random: 'r' };
const CODE_TO_DIFF = { a: 'all', v: 'veryeasy', e: 'easy', n: 'normal', m: 'medium', h: 'hard', r: 'random' };
// 計分旗標（大寫，與小寫難度碼區分）：N=正常計分（對/錯換算 100 分）、C=按字計分（我是誰）。
// 都不勾＝只算對幾題，不附旗標。
const FLAG_TO_MODE = { N: 'score100', C: 'charScore' };
// 作答語言欄（我是誰）：Lzh / Len。
const LANG_TOKEN = /^L(zh|en)$/;

function b64urlEncode(str) {
  const b64 = typeof btoa === 'function'
    ? btoa(unescape(encodeURIComponent(str)))
    : Buffer.from(str, 'utf8').toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(code) {
  const b64 = code.replace(/-/g, '+').replace(/_/g, '/');
  if (typeof atob === 'function') {
    return decodeURIComponent(escape(atob(b64)));
  }
  return Buffer.from(b64, 'base64').toString('utf8');
}

// result: { mode, season, seed, total, score, difficulty, charScore, score100, lang }
//   score：不計分/正常計分＝答對題數；按字計分＝百分制 ×100 整數。
//   旗標：N=正常計分（換算 100）、C=按字計分；不計分不附旗標。
export function encodeResult({ mode = 'type', season = '', seed, total, score, difficulty = 'all', charScore = false, score100 = false, lang = 'zh' }) {
  if (seed == null || seed === '') throw new Error('seed required');
  const modeCode = MODE_TO_CODE[mode] || 't';
  const seasonField = season || '-';
  const useChar = mode === 'color' || (mode === 'who' && charScore); // score 存百分制 ×100
  const scoreField = useChar ? String(Math.round(score * 100)) : String(score);
  const parts = [VERSION, modeCode, seasonField, seed, String(total), scoreField];
  // 難度：速度非 'all'、我是誰一律（小寫）。屬性碼不附。
  if (mode === 'speed' && difficulty && difficulty !== 'all') parts.push(DIFF_TO_CODE[difficulty] || 'a');
  else if (mode === 'who') parts.push(DIFF_TO_CODE[difficulty] || 'e');
  else if (mode === 'color') parts.push(difficulty === 'hard' ? 'h' : 'n');
  // 作答語言：我是誰一律附（對方的名字是用哪個語言答的，比較時要標示）。
  if (mode === 'who') parts.push(`L${lang === 'en' ? 'en' : 'zh'}`);
  // 計分旗標（大寫，與小寫難度碼區分）。
  if (useChar) parts.push('C');
  else if (score100) parts.push('N');
  return b64urlEncode(parts.join(SEP));
}

// 挖坑碼：把「seed + 提示模式 + 出題人挖的 9 個坑（寶可夢 key）」編成短碼。
//   k2 ~ hintFlag(h/n) ~ seed ~ key0,key1,...,key8
//   朋友開碼後須在每格避開出題人挖的那隻、選別的合法解。
export function encodeDokuTrap({ seed, pits, hintMode = 'hint' }) {
  if (seed == null || seed === '') throw new Error('seed required');
  if (!Array.isArray(pits) || pits.length !== 9 || pits.some((k) => !k)) throw new Error('need 9 pit keys');
  const parts = ['k2', hintMode === 'nohint' ? 'n' : 'h', String(seed), pits.join(',')];
  return b64urlEncode(parts.join(SEP));
}

// 自訂題庫碼（我是誰出題）：把「難度 + 計分 + seed + 自選的寶可夢清單」編成碼。
//   wc ~ diffCode ~ scoreFlag(c/n/x) ~ seed ~ key0,key1,...
export function encodeWhoCustom({ seed, keys, difficulty = 'easy', scoreMode = 'count' }) {
  if (seed == null || seed === '') throw new Error('seed required');
  if (!Array.isArray(keys) || !keys.length) throw new Error('need at least 1 key');
  const scoreFlag = scoreMode === 'char' ? 'c' : scoreMode === 'normal' ? 'n' : 'x';
  const parts = ['wc', DIFF_TO_CODE[difficulty] || 'e', scoreFlag, String(seed), keys.join(',')];
  return b64urlEncode(parts.join(SEP));
}

// 解碼成績碼；任何不合法格式都回傳 null（不丟例外，方便 UI 容錯）。
export function decodeResult(code) {
  if (!code || typeof code !== 'string') return null;
  let payload;
  try {
    payload = b64urlDecode(code);
  } catch {
    return null;
  }
  const parts = payload.split(SEP);

  if (parts[0] === VERSION && parts.length >= 6 && parts.length <= 9) {
    const [, modeCode, seasonField, s, totalStr, scoreStr] = parts;
    const mode = CODE_TO_MODE[modeCode];
    if (!mode) return null;
    const season = seasonField === '-' ? '' : seasonField;
    const seed = s;
    const total = Number(totalStr);
    const storedScore = Number(scoreStr);
    if (!seed) return null;
    if (!Number.isInteger(total) || !Number.isInteger(storedScore) || total <= 0) return null;
    // score 之後 0..2 欄：小寫＝難度、大寫＝計分旗標。
    let difficulty = 'all', flag = null, lang = null;
    for (const f of parts.slice(6)) {
      const lm = LANG_TOKEN.exec(f);
      if (lm) { if (lang || mode !== 'who') return null; lang = lm[1]; }
      else if (FLAG_TO_MODE[f]) { if (flag) return null; flag = f; }
      else { const d = CODE_TO_DIFF[f]; if (!d) return null; difficulty = d; }
    }
    // 我是誰：缺語言欄（舊碼）視為中文；其他模式不帶語言。
    const langField = mode === 'who' ? { lang: lang || 'zh' } : {};
    const charScore = flag === 'C';
    const score100 = flag === 'N';
    if (charScore && mode !== 'who' && mode !== 'color') return null;
    if (mode === 'color' && (!charScore || (difficulty !== 'normal' && difficulty !== 'hard'))) return null;
    if (charScore) {
      if (storedScore < 0 || storedScore > 10000) return null;
      return { mode, season, seed, total, score: storedScore / 100, difficulty, charScore: true, ...langField };
    }
    if (storedScore < 0 || storedScore > total) return null;
    if (score100) return { mode, season, seed, total, score: storedScore, difficulty, score100: true, ...langField };
    return { mode, season, seed, total, score: storedScore, difficulty, ...langField };
  }

  if (parts[0] === 'k2' && parts.length === 4) {
    // 挖坑碼：k2 ~ hintFlag(h/n) ~ seed ~ key0,key1,...,key8
    const [, hintFlag, seed, pitsStr] = parts;
    if (!seed) return null;
    const pits = pitsStr.split(',');
    if (pits.length !== 9 || pits.some((k) => !k)) return null;
    return { mode: 'doku-trap', seed, hintMode: hintFlag === 'n' ? 'nohint' : 'hint', pits };
  }

  if (parts[0] === 'wc' && parts.length === 5) {
    // 自訂題庫碼：wc ~ diffCode ~ scoreFlag ~ seed ~ keys
    const [, diffCode, scoreFlag, seed, keysStr] = parts;
    const difficulty = CODE_TO_DIFF[diffCode];
    if (!difficulty || !seed) return null;
    const keys = keysStr.split(',').filter(Boolean);
    if (!keys.length) return null;
    const scoreMode = scoreFlag === 'c' ? 'char' : scoreFlag === 'n' ? 'normal' : 'count';
    return { mode: 'who-custom', difficulty, scoreMode, seed, keys };
  }

  if (parts[0] === '1' && parts.length === 4) {
    // 舊版：視為屬性相剋。
    const [, s, totalStr, scoreStr] = parts;
    const total = Number(totalStr);
    const score = Number(scoreStr);
    if (!s) return null;
    if (!Number.isInteger(total) || !Number.isInteger(score)) return null;
    if (total <= 0 || score < 0 || score > total) return null;
    return { mode: 'type', season: '', seed: s, total, score, difficulty: 'all' };
  }

  return null;
}
