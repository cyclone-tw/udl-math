// 出題：純邏輯，不碰 DOM，可以直接在 Node 測。
// 規則：
//  - 範圍 10 或 20。加法 a+b 的兩個數和答案都在 0..範圍內；減法 a−b 答案 ≥ 0。
//  - 運算元從 1 開始（不出「+0」「−0」這種沒有意義的題），但減法答案可以是 0。
//  - 連續兩題不能完全一樣（同運算、同兩個數）。
//  - 錯的選項取答案 ±1～±3，落在 0..範圍內，彼此不重複，越接近答案越容易出現。

export const RANGES = [10, 20];
export const OPS = ['add', 'sub', 'mix'];
export const CHOICE_COUNTS = [2, 3];

const DEFAULTS = { range: 20, ops: 'mix', choices: 3 };

const pairCache = new Map();

/** 某運算、某範圍下所有合法的 [a, b]。 */
function pairsFor(op, range) {
  const key = `${op}:${range}`;
  let pairs = pairCache.get(key);
  if (!pairs) {
    pairs = [];
    if (op === 'add') {
      for (let a = 1; a < range; a++) {
        for (let b = 1; a + b <= range; b++) pairs.push([a, b]);
      }
    } else {
      for (let a = 1; a <= range; a++) {
        for (let b = 1; b <= a; b++) pairs.push([a, b]);
      }
    }
    pairCache.set(key, pairs);
  }
  return pairs;
}

function pickIndex(length, rng) {
  return Math.min(length - 1, Math.floor(rng() * length));
}

function shuffle(list, rng) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = pickIndex(i + 1, rng);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** 把不合法的設定值換成預設值。 */
export function normalizeConfig(config = {}) {
  return {
    range: RANGES.includes(config.range) ? config.range : DEFAULTS.range,
    ops: OPS.includes(config.ops) ? config.ops : DEFAULTS.ops,
    choices: CHOICE_COUNTS.includes(config.choices) ? config.choices : DEFAULTS.choices,
  };
}

/** 某範圍、題型下所有合法題目（[{op,a,b}]）。測試和量測用，出題也是從同一份池子抽。 */
export function listQuestions(range, ops = 'mix') {
  const r = RANGES.includes(range) ? range : DEFAULTS.range;
  const kinds = ops === 'add' ? ['add'] : ops === 'sub' ? ['sub'] : ['add', 'sub'];
  return kinds.flatMap((op) => pairsFor(op, r).map(([a, b]) => ({ op, a, b })));
}

export function isSameQuestion(x, y) {
  return Boolean(x && y) && x.op === y.op && x.a === y.a && x.b === y.b;
}

/**
 * 組選項：答案 + (count-1) 個錯的選項。
 * 錯的選項取答案 ±1～±3，在 0..range 內，彼此不重複；±1 比 ±3 更容易被選到。
 * 回傳 { options, answerIndex }，答案放在隨機位置。
 */
export function buildOptions(answer, range, count, rng = Math.random) {
  const candidates = [];
  for (let d = -3; d <= 3; d++) {
    const value = answer + d;
    if (d !== 0 && value >= 0 && value <= range) {
      candidates.push({ value, weight: 4 - Math.abs(d) });
    }
  }
  const wrong = [];
  while (wrong.length < count - 1 && candidates.length > 0) {
    const total = candidates.reduce((sum, c) => sum + c.weight, 0);
    let roll = rng() * total;
    let index = candidates.length - 1;
    for (let i = 0; i < candidates.length; i++) {
      roll -= candidates[i].weight;
      if (roll < 0) {
        index = i;
        break;
      }
    }
    wrong.push(candidates[index].value);
    candidates.splice(index, 1);
  }
  const options = shuffle([answer, ...wrong], rng);
  return { options, answerIndex: options.indexOf(answer) };
}

/**
 * 出一題。
 * @param {{range?:10|20, ops?:'add'|'sub'|'mix', choices?:2|3, prev?:object|null, rng?:()=>number}} params
 * @returns {{op:'add'|'sub', a:number, b:number, answer:number, range:number, options:number[], answerIndex:number}}
 */
export function createQuestion(params = {}) {
  const { range, ops, choices } = normalizeConfig(params);
  const { prev = null, rng = Math.random } = params;

  const op = ops === 'mix' ? (rng() < 0.5 ? 'add' : 'sub') : ops;
  const pool = pairsFor(op, range);

  let pair = pool[pickIndex(pool.length, rng)];
  if (prev && prev.op === op && prev.a === pair[0] && prev.b === pair[1]) {
    // 抽到和上一題一樣：直接取下一個不同的組合（池子至少有 45 組，一定找得到）。
    const at = pool.indexOf(pair);
    pair = pool[(at + 1) % pool.length];
  }

  const [a, b] = pair;
  const answer = op === 'add' ? a + b : a - b;
  const { options, answerIndex } = buildOptions(answer, range, choices, rng);
  return { op, a, b, answer, range, options, answerIndex };
}

/** 車頭上的算式，例如「7 + 5 = ?」「12 − 4 = ?」（減號用 U+2212）。 */
export function formatQuestion(q) {
  return `${q.a} ${q.op === 'add' ? '+' : '−'} ${q.b} = ?`;
}

/** 朗讀的句子，例如「7 加 5 等於多少」「12 減 4 等於多少」。 */
export function speechText(q) {
  return `${q.a} ${q.op === 'add' ? '加' : '減'} ${q.b} 等於多少`;
}
