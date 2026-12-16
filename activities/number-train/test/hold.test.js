// 長按：用假時鐘、假按鈕在 Node 裡測。齒輪和 QR 按鈕共用同一個 hold.js。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHold, attachHold, createHoldGroup, HOLD_MS, RING_LENGTH } from '../src/hold.js';

// 假時鐘＋假的 requestAnimationFrame：advance(ms) 之後把到期的幀跑完
function fakeClock() {
  let t = 0;
  let nextId = 1;
  const frames = new Map();
  return {
    now: () => t,
    requestFrame: (fn) => {
      const id = nextId++;
      frames.set(id, fn);
      return id;
    },
    cancelFrame: (id) => frames.delete(id),
    advance(ms, step = 16) {
      const end = t + ms;
      while (t < end) {
        t = Math.min(end, t + step);
        const due = [...frames.entries()];
        frames.clear();
        for (const [, fn] of due) fn();
      }
    },
    pending: () => frames.size,
  };
}

function setup(extra = {}) {
  const clock = fakeClock();
  const group = createHoldGroup();
  const log = { complete: 0, progress: [] };
  const hold = createHold({
    group,
    now: clock.now,
    requestFrame: clock.requestFrame,
    cancelFrame: clock.cancelFrame,
    onProgress: (p) => log.progress.push(p),
    onComplete: () => log.complete++,
    ...extra,
  });
  return { clock, group, log, hold };
}

test('按滿 2 秒才打開；差一點點（1999 ms）放開不打開', () => {
  assert.equal(HOLD_MS, 2000);
  const a = setup();
  a.hold.start();
  a.clock.advance(1990);
  assert.equal(a.log.complete, 0);
  a.hold.cancel();
  a.clock.advance(1000);
  assert.equal(a.log.complete, 0, '放開後就算時間再過也不能打開');
  assert.equal(a.hold.isHolding(), false);
  assert.equal(a.log.progress.at(-1), 0, '放開後進度圈歸零');

  const b = setup();
  b.hold.start();
  b.clock.advance(2000);
  assert.equal(b.log.complete, 1);
  assert.equal(b.hold.isHolding(), false);
  assert.equal(b.clock.pending(), 0, '打開後不留下排程');
});

test('長按不到 2 秒就放開：不打開（0.1、0.5、1、1.9 秒）', () => {
  for (const ms of [100, 500, 1000, 1900]) {
    const s = setup();
    s.hold.start();
    s.clock.advance(ms);
    s.hold.cancel();
    s.clock.advance(5000);
    assert.equal(s.log.complete, 0, `${ms} ms`);
  }
});

test('進度圈：進度從 0 慢慢到 1，打開後歸零', () => {
  const s = setup();
  s.hold.start();
  s.clock.advance(1000);
  const mid = s.log.progress.filter((p) => p > 0 && p < 1);
  assert.ok(mid.length > 10 && mid.every((p, i) => i === 0 || p >= mid[i - 1]));
  assert.ok(Math.abs(Math.max(...mid) - 0.5) < 0.05, `1 秒時約一半：${Math.max(...mid)}`);
  s.clock.advance(1000);
  assert.equal(s.log.progress.at(-1), 0);
  assert.ok(s.log.progress.includes(1));
});

test('兩指同時長按兩個按鈕：先按的算，另一個起算不了，最多只開一次', () => {
  const clock = fakeClock();
  const group = createHoldGroup();
  let opened = 0;
  const common = { group, now: clock.now, requestFrame: clock.requestFrame, cancelFrame: clock.cancelFrame, onComplete: () => opened++ };
  const gear = createHold(common);
  const qr = createHold(common);
  assert.equal(gear.start(), true);
  assert.equal(qr.start(), false);
  assert.equal(qr.isHolding(), false);
  clock.advance(2500);
  assert.equal(opened, 1);
  // 打開之後可以再開始新的長按
  assert.equal(qr.start(), true);
  clock.advance(2000);
  assert.equal(opened, 2);
});

test('canStart 為 false（已有視窗開著）時不起算', () => {
  const s = setup({ canStart: () => false });
  assert.equal(s.hold.start(), false);
  s.clock.advance(3000);
  assert.equal(s.log.complete, 0);
});

// ---- 接到按鈕上的事件 ----

function fakeButton() {
  const target = new EventTarget();
  target.captured = [];
  target.setPointerCapture = (id) => target.captured.push(id);
  return target;
}
function fire(target, type, props = {}) {
  const event = Object.assign(new Event(type, { cancelable: true }), props);
  target.dispatchEvent(event);
  return event;
}
function wired(extra = {}) {
  const clock = fakeClock();
  const group = createHoldGroup();
  const button = fakeButton();
  const ring = { style: {} };
  let opened = 0;
  attachHold(button, {
    ring,
    group,
    now: clock.now,
    requestFrame: clock.requestFrame,
    cancelFrame: clock.cancelFrame,
    onComplete: () => opened++,
    ...extra,
  });
  return { clock, group, button, ring, opened: () => opened };
}

test('指標（滑鼠／觸控）：按住 2 秒打開；放開、取消、失去捕捉都會取消', () => {
  for (const cancelType of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    const w = wired();
    fire(w.button, 'pointerdown', { pointerType: 'touch', pointerId: 7 });
    assert.deepEqual(w.button.captured, [7]);
    w.clock.advance(1500);
    fire(w.button, cancelType);
    w.clock.advance(2000);
    assert.equal(w.opened(), 0, cancelType);
    assert.equal(w.ring.style.strokeDashoffset, String(RING_LENGTH), '進度圈歸零');
  }
  const ok = wired();
  fire(ok.button, 'pointerdown', { pointerType: 'touch', pointerId: 1 });
  ok.clock.advance(2000);
  assert.equal(ok.opened(), 1);
});

test('滑鼠右鍵不起算；長按不跳出右鍵選單', () => {
  const w = wired();
  fire(w.button, 'pointerdown', { pointerType: 'mouse', button: 2, pointerId: 1 });
  w.clock.advance(3000);
  assert.equal(w.opened(), 0);
  assert.equal(fire(w.button, 'contextmenu').defaultPrevented, true);
});

test('鍵盤：按住 Enter／空白鍵 2 秒打開（含 repeat:true 的重複事件不重新計時）', () => {
  for (const key of ['Enter', ' ']) {
    const w = wired();
    fire(w.button, 'keydown', { key, repeat: false });
    assert.equal(w.group.keyHeld, true);
    for (let i = 0; i < 10; i++) {
      w.clock.advance(150);
      const repeat = fire(w.button, 'keydown', { key, repeat: true });
      assert.equal(repeat.defaultPrevented, true, '重複的按鍵不能變成一般點擊');
    }
    assert.equal(w.opened(), 0, `1.5 秒時還不能打開（${JSON.stringify(key)}）`);
    w.clock.advance(500);
    assert.equal(w.opened(), 1, `按滿 2 秒就打開（${JSON.stringify(key)}），repeat 沒有讓它重新計時`);
  }
});

test('鍵盤：不到 2 秒放開（keyup）不打開；失焦也取消', () => {
  const a = wired();
  fire(a.button, 'keydown', { key: 'Enter', repeat: false });
  a.clock.advance(1900);
  fire(a.button, 'keyup', { key: 'Enter' });
  a.clock.advance(3000);
  assert.equal(a.opened(), 0);
  const b = wired();
  fire(b.button, 'keydown', { key: ' ', repeat: false });
  b.clock.advance(1000);
  fire(b.button, 'blur');
  b.clock.advance(3000);
  assert.equal(b.opened(), 0);
});

test('只有 repeat:true 的 keydown（沒有第一下）不能起算', () => {
  const w = wired();
  fire(w.button, 'keydown', { key: 'Enter', repeat: true });
  w.clock.advance(5000);
  assert.equal(w.opened(), 0);
  assert.equal(w.group.keyHeld, false);
});

test('減少動態：進度圈改成一格一格（四段）跳，不連續滑動；長按 2 秒照樣有效', () => {
  const w = wired({ reduceMotion: () => true });
  const seen = new Set();
  fire(w.button, 'pointerdown', { pointerType: 'touch', pointerId: 1 });
  for (let i = 0; i < 100; i++) {
    w.clock.advance(16);
    seen.add(w.ring.style.strokeDashoffset);
  }
  assert.ok(seen.size <= 5, `減少動態時最多 5 種進度（0/¼/½/¾/滿），實際 ${seen.size}`);
  w.clock.advance(1000);
  assert.equal(w.opened(), 1);
});

test('兩個按鈕同時按（兩指）：只有一個會打開', () => {
  const clock = fakeClock();
  const group = createHoldGroup();
  const gear = fakeButton();
  const qr = fakeButton();
  const opened = [];
  const common = { group, now: clock.now, requestFrame: clock.requestFrame, cancelFrame: clock.cancelFrame };
  attachHold(gear, { ...common, ring: { style: {} }, onComplete: () => opened.push('gear') });
  attachHold(qr, { ...common, ring: { style: {} }, onComplete: () => opened.push('qr') });
  fire(gear, 'pointerdown', { pointerType: 'touch', pointerId: 1 });
  clock.advance(30);
  fire(qr, 'pointerdown', { pointerType: 'touch', pointerId: 2 });
  clock.advance(3000);
  assert.deepEqual(opened, ['gear']);
});
