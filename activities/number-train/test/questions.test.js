import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createQuestion,
  buildOptions,
  formatQuestion,
  speechText,
  isSameQuestion,
  normalizeConfig,
  listQuestions,
} from '../src/questions.js';

const RANGES = [10, 20];
const OPS = ['add', 'sub', 'mix'];
const CHOICES = [2, 3];

/** 固定種子的亂數，測試結果可重現。 */
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function forEachConfig(fn) {
  for (const range of RANGES) for (const ops of OPS) for (const choices of CHOICES) fn({ range, ops, choices });
}

test('出題範圍：兩數和答案都在 0..範圍內，減法答案不為負（跑 1000 題）', () => {
  forEachConfig((cfg) => {
    let prev = null;
    for (let i = 0; i < 1000; i++) {
      const q = createQuestion({ ...cfg, prev });
      prev = q;
      const label = JSON.stringify({ ...cfg, a: q.a, b: q.b, op: q.op });
      assert.ok(Number.isInteger(q.a) && Number.isInteger(q.b), `整數 ${label}`);
      assert.ok(q.a >= 0 && q.a <= cfg.range, `a 在範圍內 ${label}`);
      assert.ok(q.b >= 0 && q.b <= cfg.range, `b 在範圍內 ${label}`);
      assert.ok(q.answer >= 0 && q.answer <= cfg.range, `答案在範圍內 ${label}`);
      if (q.op === 'add') {
        assert.equal(q.answer, q.a + q.b, label);
        assert.ok(q.a + q.b <= cfg.range, `加法和不超過範圍 ${label}`);
      } else {
        assert.equal(q.op, 'sub');
        assert.equal(q.answer, q.a - q.b, label);
        assert.ok(q.a - q.b >= 0, `減法不為負 ${label}`);
      }
    }
  });
});

test('題型：只有加法就只出加法、只有減法就只出減法、混合兩種都會出', () => {
  for (const range of RANGES) {
    const seen = { add: 0, sub: 0 };
    for (let i = 0; i < 300; i++) {
      assert.equal(createQuestion({ range, ops: 'add', choices: 3 }).op, 'add');
      assert.equal(createQuestion({ range, ops: 'sub', choices: 3 }).op, 'sub');
      seen[createQuestion({ range, ops: 'mix', choices: 3 }).op] += 1;
    }
    assert.ok(seen.add > 60 && seen.sub > 60, `混合兩種都要出現：${JSON.stringify(seen)}`);
  }
});

test('連續兩題不會一模一樣（同運算、同兩個數），每種設定跑 1000 題', () => {
  forEachConfig((cfg) => {
    let prev = null;
    for (let i = 0; i < 1000; i++) {
      const q = createQuestion({ ...cfg, prev });
      if (prev) {
        assert.ok(!isSameQuestion(prev, q), `第 ${i} 題和上一題相同：${JSON.stringify(cfg)} ${q.a} ${q.op} ${q.b}`);
      }
      prev = q;
    }
  });
});

test('連續不重複：就算亂數一直抽到同一個數也會換題', () => {
  const stuck = () => 0; // 永遠抽到池子的第一個
  let prev = null;
  for (let i = 0; i < 50; i++) {
    const q = createQuestion({ range: 10, ops: 'add', choices: 3, prev, rng: stuck });
    if (prev) assert.ok(!isSameQuestion(prev, q));
    prev = q;
  }
});

test('選項：數量等於設定的 2 或 3，答案恰好出現一次，位置正確', () => {
  forEachConfig((cfg) => {
    for (let i = 0; i < 1000; i++) {
      const q = createQuestion(cfg);
      assert.equal(q.options.length, cfg.choices);
      assert.equal(q.options.filter((v) => v === q.answer).length, 1);
      assert.equal(q.options[q.answerIndex], q.answer);
    }
  });
});

test('錯誤選項：在 0..範圍內、彼此不重複、離答案 1～3（跑 1000 題）', () => {
  forEachConfig((cfg) => {
    for (let i = 0; i < 1000; i++) {
      const q = createQuestion(cfg);
      const label = JSON.stringify({ ...cfg, answer: q.answer, options: q.options });
      assert.equal(new Set(q.options).size, q.options.length, `選項不重複 ${label}`);
      for (const value of q.options) {
        assert.ok(Number.isInteger(value) && value >= 0 && value <= cfg.range, `選項在範圍內 ${label}`);
        if (value !== q.answer) {
          const gap = Math.abs(value - q.answer);
          assert.ok(gap >= 1 && gap <= 3, `錯誤選項離答案 1～3 ${label}`);
        }
      }
    }
  });
});

test('錯誤選項：答案在邊界（0、範圍上限）時仍湊得出選項', () => {
  for (const range of RANGES) {
    for (const answer of [0, 1, range - 1, range]) {
      for (const count of CHOICES) {
        for (let i = 0; i < 200; i++) {
          const { options, answerIndex } = buildOptions(answer, range, count);
          assert.equal(options.length, count);
          assert.equal(new Set(options).size, count);
          assert.equal(options[answerIndex], answer);
          assert.ok(options.every((v) => v >= 0 && v <= range));
        }
      }
    }
  }
});

test('答案位置是隨機的：每個位置都會出現', () => {
  for (const choices of CHOICES) {
    const seen = new Set();
    for (let i = 0; i < 500; i++) seen.add(createQuestion({ range: 20, ops: 'mix', choices }).answerIndex);
    assert.equal(seen.size, choices, `${choices} 個選項，答案位置出現過 ${[...seen].sort()}`);
  }
});

test('錯誤選項偏向接近答案：±1 比 ±3 常出現', () => {
  const rng = seeded(7);
  const counts = { 1: 0, 2: 0, 3: 0 };
  for (let i = 0; i < 3000; i++) {
    const { options, answerIndex } = buildOptions(10, 20, 2, rng);
    const wrong = options[1 - answerIndex];
    counts[Math.abs(wrong - 10)] += 1;
  }
  assert.ok(counts[1] > counts[2] && counts[2] > counts[3], JSON.stringify(counts));
});

test('同一個種子出同一串題目（rng 可注入）', () => {
  const run = (seed) => {
    const rng = seeded(seed);
    let prev = null;
    const out = [];
    for (let i = 0; i < 20; i++) {
      prev = createQuestion({ range: 20, ops: 'mix', choices: 3, prev, rng });
      out.push(formatQuestion(prev) + prev.options.join(','));
    }
    return out;
  };
  assert.deepEqual(run(42), run(42));
  assert.notDeepEqual(run(42), run(43));
});

test('不合法的設定換成預設值，不會當掉', () => {
  assert.deepEqual(normalizeConfig({ range: 15, ops: 'mul', choices: 5 }), { range: 20, ops: 'mix', choices: 3 });
  assert.deepEqual(normalizeConfig(), { range: 20, ops: 'mix', choices: 3 });
  const q = createQuestion({ range: 99, ops: 'x', choices: 9 });
  assert.equal(q.options.length, 3);
  assert.ok(q.answer >= 0 && q.answer <= 20);
});

test('算式與朗讀文字格式', () => {
  assert.equal(formatQuestion({ op: 'add', a: 7, b: 5 }), '7 + 5 = ?');
  assert.equal(formatQuestion({ op: 'sub', a: 12, b: 4 }), '12 − 4 = ?');
  assert.equal(speechText({ op: 'add', a: 7, b: 5 }), '7 加 5 等於多少');
  assert.equal(speechText({ op: 'sub', a: 12, b: 4 }), '12 減 4 等於多少');
});

test('listQuestions：列出所有合法題目，數量正確，而且出題只會從這份清單裡來', () => {
  assert.equal(listQuestions(10, 'add').length, 45);
  assert.equal(listQuestions(10, 'sub').length, 55);
  assert.equal(listQuestions(20, 'add').length, 190);
  assert.equal(listQuestions(20, 'sub').length, 210);
  assert.equal(listQuestions(20, 'mix').length, 400);
  assert.ok(listQuestions(20, 'sub').some((q) => q.a === 20 && q.b === 20), '20 − 20 是合法題目');
  for (const range of RANGES) {
    const keys = new Set(listQuestions(range, 'mix').map((q) => `${q.op}:${q.a}:${q.b}`));
    for (let i = 0; i < 2000; i++) {
      const q = createQuestion({ range, ops: 'mix', choices: 3 });
      assert.ok(keys.has(`${q.op}:${q.a}:${q.b}`), `${q.a} ${q.op} ${q.b} 不在清單內`);
    }
  }
});
