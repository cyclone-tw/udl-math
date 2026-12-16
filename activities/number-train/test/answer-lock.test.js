// 換題後短暫鎖住選答（純邏輯，假時鐘）
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnswerLock, LOCK_MS } from '../src/answer-lock.js';

test('鎖定：換題後 LOCK_MS 內不接受，時間一到就接受', () => {
  let t = 1000;
  const lock = createAnswerLock({ now: () => t });
  assert.equal(lock.isLocked(), false, '還沒鎖過就不鎖');
  lock.lock();
  for (const dt of [0, 50, 80, 200, LOCK_MS - 1]) {
    t = 1000 + dt;
    assert.equal(lock.isLocked(), true, `${dt}ms 要鎖住`);
  }
  for (const dt of [LOCK_MS, LOCK_MS + 1, 1000]) {
    t = 1000 + dt;
    assert.equal(lock.isLocked(), false, `${dt}ms 要放行`);
  }
});

test('鎖定時間：夠長擋掉連點（≥ 250ms），夠短孩子不會覺得沒反應（≤ 400ms）', () => {
  assert.ok(LOCK_MS >= 250 && LOCK_MS <= 400, `LOCK_MS=${LOCK_MS}`);
});

test('reset（再開一班、改設定重開）立刻解鎖；再鎖一次會重新計時', () => {
  let t = 0;
  const lock = createAnswerLock({ now: () => t });
  lock.lock();
  lock.reset();
  assert.equal(lock.isLocked(), false);
  lock.lock();
  t = 250;
  lock.lock();
  t = 250 + LOCK_MS - 1;
  assert.equal(lock.isLocked(), true);
  t = 250 + LOCK_MS;
  assert.equal(lock.isLocked(), false);
});

test('可以另外建一個鎖（到站用 500ms）：兩個鎖互不影響', () => {
  let t = 0;
  const answer = createAnswerLock({ now: () => t });
  const station = createAnswerLock({ lockMs: 500, now: () => t });
  station.lock();
  assert.equal(answer.isLocked(), false);
  t = LOCK_MS + 1;
  assert.equal(station.isLocked(), true, '300ms 後到站鎖仍鎖著');
  t = 499;
  assert.equal(station.isLocked(), true);
  t = 500;
  assert.equal(station.isLocked(), false);
});
