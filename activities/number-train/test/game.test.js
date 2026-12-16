import test from 'node:test';
import assert from 'node:assert/strict';
import { createRun, buildHintCells, TRAIN_LENGTH } from '../src/game.js';

const settings = { range: 20, ops: 'mix', choices: 3, speak: false };

function wrongValue(q) {
  return q.options.find((v) => v !== q.answer);
}

test('一班火車是 10 節', () => {
  assert.equal(TRAIN_LENGTH, 10);
});

test('全部一次就選對：掛滿 10 節到站，紀錄是 10 題、0 次提示', () => {
  const run = createRun(settings);
  let last;
  for (let i = 0; i < TRAIN_LENGTH; i++) {
    const q = run.next();
    last = run.pick(q.answer);
    assert.equal(last.firstTry, true);
    assert.equal(last.type, i === TRAIN_LENGTH - 1 ? 'arrived' : 'correct');
  }
  assert.equal(last.type, 'arrived');
  const rec = run.record(new Date('2026-12-16T08:00:00Z'));
  assert.deepEqual(rec, { date: '2026-12-16T08:00:00.000Z', range: 20, ops: 'mix', firstTryCorrect: 10, hintsUsed: 0 });
});

test('選錯第一次不出提示，第二次才出；一題只算一次提示；之後還能選', () => {
  const run = createRun(settings);
  const q = run.next();
  const w = wrongValue(q);
  assert.deepEqual(run.pick(w), { type: 'wrong', hint: false });
  assert.deepEqual(run.pick(w), { type: 'wrong', hint: true });
  assert.deepEqual(run.pick(w), { type: 'wrong', hint: false }); // 同一題不重複算提示
  assert.equal(run.state.hints, 1);
  const done = run.pick(q.answer); // 提示後還能繼續選
  assert.equal(done.type, 'correct');
  assert.equal(done.firstTry, false);
  assert.equal(run.state.firstTry, 0);
  assert.equal(run.state.hitched, 1);
});

test('選錯不扣分：掛上去的車廂數不會減少', () => {
  const run = createRun(settings);
  let q = run.next();
  run.pick(q.answer);
  q = run.next();
  run.pick(wrongValue(q));
  assert.equal(run.state.hitched, 1);
  run.pick(q.answer);
  assert.equal(run.state.hitched, 2);
});

test('錯過的題不算一次就選對；紀錄記下提示次數', () => {
  const run = createRun({ ...settings, range: 10, ops: 'add', choices: 2 });
  for (let i = 0; i < TRAIN_LENGTH; i++) {
    const q = run.next();
    if (i < 3) {
      run.pick(wrongValue(q));
      run.pick(wrongValue(q)); // 第二次錯，出提示
    } else if (i === 3) {
      run.pick(wrongValue(q)); // 只錯一次，沒有提示
    }
    run.pick(q.answer);
  }
  const rec = run.record();
  assert.equal(rec.firstTryCorrect, 6);
  assert.equal(rec.hintsUsed, 3);
  assert.equal(rec.range, 10);
  assert.equal(rec.ops, 'add');
});

test('選對之後、下一題出現前，不接受點選；到站後也不接受', () => {
  const run = createRun(settings);
  const q = run.next();
  assert.equal(run.pick(q.answer).type, 'correct');
  assert.equal(run.pick(q.answer).type, 'ignored');
  for (let i = 1; i < TRAIN_LENGTH; i++) run.pick(run.next().answer);
  assert.equal(run.state.done, true);
  assert.equal(run.pick(0).type, 'ignored');
});

test('每一班都照設定出題，而且連續兩題不一樣', () => {
  const run = createRun({ range: 10, ops: 'sub', choices: 2, speak: false });
  let prev = null;
  for (let i = 0; i < TRAIN_LENGTH; i++) {
    const q = run.next();
    assert.equal(q.op, 'sub');
    assert.equal(q.options.length, 2);
    assert.ok(q.a <= 10);
    if (prev) assert.ok(!(prev.a === q.a && prev.b === q.b));
    prev = q;
    run.pick(q.answer);
  }
});

test('提示十格框：加法 7+5 用兩種顏色，20 以內畫兩個十格框', () => {
  const cells = buildHintCells({ op: 'add', a: 7, b: 5 }, 20);
  assert.equal(cells.length, 20);
  assert.deepEqual(cells.slice(0, 7), Array(7).fill('a'));
  assert.deepEqual(cells.slice(7, 12), Array(5).fill('b'));
  assert.deepEqual(cells.slice(12), Array(8).fill(''));
});

test('提示十格框：減法 12−4 先畫 12 個圓點，被拿走的 4 個是空心淡色圓；10 以內一個框', () => {
  const cells = buildHintCells({ op: 'sub', a: 12, b: 4 }, 20);
  assert.equal(cells.filter((c) => c === 'a').length, 8);
  assert.equal(cells.filter((c) => c === 'gone').length, 4);
  assert.equal(cells.filter((c) => c === 'b').length, 0);
  assert.deepEqual(cells.slice(8, 12), Array(4).fill('gone'));

  const small = buildHintCells({ op: 'sub', a: 5, b: 5 }, 10);
  assert.equal(small.length, 10);
  assert.deepEqual(small.slice(0, 5), Array(5).fill('gone'));
});

test('提示十格框：任何題目都放得進格子', () => {
  for (const range of [10, 20]) {
    for (let a = 1; a <= range; a++) {
      for (let b = 1; b <= range; b++) {
        if (a + b <= range) {
          const cells = buildHintCells({ op: 'add', a, b }, range);
          assert.equal(cells.filter(Boolean).length, a + b);
        }
        if (b <= a) {
          const cells = buildHintCells({ op: 'sub', a, b }, range);
          assert.equal(cells.filter(Boolean).length, a);
        }
      }
    }
  }
});
