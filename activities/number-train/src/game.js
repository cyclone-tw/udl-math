// 一班火車的流程：純邏輯，不碰 DOM。畫面（main.js）只負責把結果畫出來。
//
//  - 每題：選對 → 車廂掛上火車、換下一題；選錯 → 不扣分，同一題錯第二次出提示（一題只算一次提示）。
//  - 掛滿 TRAIN_LENGTH 節就到站，到站時可以取得一筆紀錄。
//  - 「一次就選對」：這一題在選對之前沒有選錯過。

import { createQuestion, normalizeConfig } from './questions.js';

export const TRAIN_LENGTH = 10;
export const HINT_AFTER_WRONG = 2;

export function createRun(settings, { rng = Math.random } = {}) {
  const config = normalizeConfig(settings);
  const state = {
    hitched: 0,
    firstTry: 0,
    hints: 0,
    wrong: 0,
    hintShown: false,
    done: false,
    locked: false, // 選對後、下一題出現前不接受點選
    question: null,
  };

  function next() {
    state.question = createQuestion({ ...config, prev: state.question, rng });
    state.wrong = 0;
    state.hintShown = false;
    state.locked = false;
    return state.question;
  }

  /**
   * 玩家點了某個數字。
   * 回傳 { type: 'ignored' | 'wrong' | 'correct' | 'arrived', hint?, firstTry? }
   */
  function pick(value) {
    if (state.done || state.locked || !state.question) return { type: 'ignored' };

    if (value !== state.question.answer) {
      state.wrong += 1;
      let hint = false;
      if (state.wrong >= HINT_AFTER_WRONG && !state.hintShown) {
        state.hintShown = true;
        state.hints += 1;
        hint = true;
      }
      return { type: 'wrong', hint };
    }

    const firstTry = state.wrong === 0;
    if (firstTry) state.firstTry += 1;
    state.hitched += 1;
    state.locked = true;
    if (state.hitched >= TRAIN_LENGTH) {
      state.done = true;
      return { type: 'arrived', firstTry };
    }
    return { type: 'correct', firstTry };
  }

  /** 到站時要存的一筆紀錄。 */
  function record(now = new Date()) {
    return {
      date: now.toISOString(),
      range: config.range,
      ops: config.ops,
      firstTryCorrect: state.firstTry,
      hintsUsed: state.hints,
    };
  }

  return { state, config, next, pick, record };
}

/**
 * 提示用的十格框內容。回傳每一格的狀態：'a'（第一種顏色）、'b'（第二種顏色）、
 * 'gone'（被拿走、畫成空心淡色圓）、''（空格）。
 * 20 以內用兩個十格框（20 格），10 以內用一個（10 格）。
 *  - 加法：前 a 格 'a'，接著 b 格 'b'。
 *  - 減法：先畫 a 個圓點，其中最後 b 個是被拿走的 'gone'，前面 a−b 個是 'a'。
 */
export function buildHintCells(q, range) {
  const total = range === 20 ? 20 : 10;
  const cells = new Array(total).fill('');
  if (q.op === 'add') {
    for (let i = 0; i < q.a + q.b && i < total; i++) cells[i] = i < q.a ? 'a' : 'b';
  } else {
    for (let i = 0; i < q.a && i < total; i++) cells[i] = i < q.a - q.b ? 'a' : 'gone';
  }
  return cells;
}
