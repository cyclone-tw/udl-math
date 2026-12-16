import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SETTINGS,
  RECORDS_KEY,
  SETTINGS_KEY,
  MAX_RECORDS,
  addRecord,
  loadRecords,
  loadSettings,
  resetMemoryFallback,
  saveSettings,
} from '../src/storage.js';

/** 假的 localStorage。 */
function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => void data.set(k, String(v)),
    removeItem: (k) => void data.delete(k),
  };
}

const goodRecord = (n = 0) => ({
  date: new Date(Date.UTC(2026, 11, 16, 8, n)).toISOString(),
  range: 20,
  ops: 'mix',
  firstTryCorrect: 7,
  hintsUsed: 2,
});

test.beforeEach(() => resetMemoryFallback());

test('設定：沒有資料時回預設值', () => {
  resetMemoryFallback();
  assert.deepEqual(loadSettings(fakeStorage()), DEFAULT_SETTINGS);
});

test('設定：存了再讀得回來', () => {
  const s = fakeStorage();
  const wanted = { range: 10, ops: 'sub', choices: 2, speak: true };
  saveSettings(wanted, s);
  assert.deepEqual(JSON.parse(s.data.get(SETTINGS_KEY)), wanted);
  assert.deepEqual(loadSettings(s), wanted);
});

test('設定：壞資料（不是 JSON、不是物件、欄位型別錯）時回預設值，不丟例外', () => {
  const garbage = ['{oops', '', 'null', '123', '"text"', '[1,2,3]', 'true', '{"range":"10"}'];
  for (const raw of garbage) {
    const s = fakeStorage({ [SETTINGS_KEY]: raw });
    assert.deepEqual(loadSettings(s), DEFAULT_SETTINGS, `原始資料：${raw}`);
  }
});

test('設定：壞掉的欄位用預設、好的欄位保留', () => {
  const s = fakeStorage({
    [SETTINGS_KEY]: JSON.stringify({ range: 15, ops: 'sub', choices: 7, speak: 'yes', name: '小明' }),
  });
  assert.deepEqual(loadSettings(s), { ...DEFAULT_SETTINGS, ops: 'sub' });
});

test('設定：只會存規定的四個欄位，不存其他資料', () => {
  const s = fakeStorage();
  saveSettings({ range: 10, ops: 'add', choices: 3, speak: false, name: '小明', note: 'x' }, s);
  assert.deepEqual(Object.keys(JSON.parse(s.data.get(SETTINGS_KEY))).sort(), ['choices', 'ops', 'range', 'speak']);
});

test('localStorage 不能用（沒有、讀取丟例外、寫入丟例外）時用預設值、不會當掉', () => {
  const brokenRead = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
  };
  for (const storage of [null, brokenRead]) {
    resetMemoryFallback();
    assert.deepEqual(loadSettings(storage), DEFAULT_SETTINGS);
    assert.deepEqual(loadRecords(storage), []);
    assert.doesNotThrow(() => saveSettings({ range: 10, ops: 'add', choices: 2, speak: false }, storage));
    assert.doesNotThrow(() => addRecord(goodRecord(), storage));
    // 這一次開著的頁面內還記得住
    assert.equal(loadSettings(storage).range, 10);
    assert.equal(loadRecords(storage).length, 1);
  }
  resetMemoryFallback();
});

test('紀錄：沒有資料時是空陣列；壞資料時是空陣列', () => {
  resetMemoryFallback();
  assert.deepEqual(loadRecords(fakeStorage()), []);
  for (const raw of ['{oops', 'null', '{}', '"x"', '42']) {
    assert.deepEqual(loadRecords(fakeStorage({ [RECORDS_KEY]: raw })), [], `原始資料：${raw}`);
  }
});

test('紀錄：壞的單筆被略過，好的保留', () => {
  const s = fakeStorage({
    [RECORDS_KEY]: JSON.stringify([
      goodRecord(1),
      { date: 'not-a-date', range: 20, ops: 'mix', firstTryCorrect: 3, hintsUsed: 0 },
      { ...goodRecord(2), range: 15 },
      { ...goodRecord(3), ops: 'mul' },
      { ...goodRecord(4), firstTryCorrect: -1 },
      { ...goodRecord(5), hintsUsed: 1.5 },
      null,
      'x',
      goodRecord(6),
    ]),
  });
  assert.deepEqual(loadRecords(s), [goodRecord(1), goodRecord(6)]);
});

test('紀錄：新增後讀得回來，只留規定的五個欄位', () => {
  const s = fakeStorage();
  addRecord({ ...goodRecord(1), studentName: '小明' }, s);
  addRecord(goodRecord(2), s);
  const records = loadRecords(s);
  assert.deepEqual(records, [goodRecord(1), goodRecord(2)]);
  for (const r of JSON.parse(s.data.get(RECORDS_KEY))) {
    assert.deepEqual(Object.keys(r).sort(), ['date', 'firstTryCorrect', 'hintsUsed', 'ops', 'range']);
  }
});

test('紀錄：只留最新 200 筆', () => {
  const s = fakeStorage();
  for (let i = 0; i < 230; i++) addRecord({ ...goodRecord(0), firstTryCorrect: i % 11, hintsUsed: i % 7, date: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString() }, s);
  const records = loadRecords(s);
  assert.equal(MAX_RECORDS, 200);
  assert.equal(records.length, 200);
  assert.equal(records[0].date, new Date(Date.UTC(2026, 0, 1, 0, 30)).toISOString());
  assert.equal(records.at(-1).date, new Date(Date.UTC(2026, 0, 1, 0, 229)).toISOString());
});

test('紀錄：已經超過 200 筆的舊資料讀進來也只留最新 200 筆', () => {
  const many = Array.from({ length: 250 }, (_, i) => ({ ...goodRecord(0), date: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString() }));
  const records = loadRecords(fakeStorage({ [RECORDS_KEY]: JSON.stringify(many) }));
  assert.equal(records.length, 200);
  assert.equal(records.at(-1).date, many.at(-1).date);
});

test('紀錄：不合格的新紀錄不會被存進去', () => {
  const s = fakeStorage();
  addRecord({ date: 'x', range: 20, ops: 'mix', firstTryCorrect: 1, hintsUsed: 1 }, s);
  assert.equal(s.data.has(RECORDS_KEY), false);
  assert.deepEqual(loadRecords(s), []);
});

// 外部審查 #1：容量滿了（setItem 丟 QuotaExceededError）但 getItem 還讀得到舊資料時，
// 這一頁讀回來要以「這一頁寫過的值」為準，不能退回舊資料。
function quotaFullStorage(initial = {}) {
  const base = fakeStorage(initial);
  return {
    ...base,
    setItem() {
      const err = new Error('The quota has been exceeded.');
      err.name = 'QuotaExceededError';
      throw err;
    },
  };
}

test('寫入失敗（容量滿）：剛存的設定，這一頁再讀得到新值，不是舊資料', () => {
  const s = quotaFullStorage({ [SETTINGS_KEY]: JSON.stringify({ range: 20, ops: 'mix', choices: 3, speak: false }) });
  const saved = saveSettings({ range: 10, ops: 'sub', choices: 2, speak: true }, s);
  assert.deepEqual(saved, { range: 10, ops: 'sub', choices: 2, speak: true });
  assert.deepEqual(loadSettings(s), { range: 10, ops: 'sub', choices: 2, speak: true });
});

test('寫入失敗（容量滿）：剛新增的每一筆紀錄，這一頁再讀都在，舊紀錄也還在', () => {
  const s = quotaFullStorage({ [RECORDS_KEY]: JSON.stringify([goodRecord(0)]) });
  addRecord(goodRecord(1), s);
  addRecord(goodRecord(2), s);
  assert.deepEqual(loadRecords(s), [goodRecord(0), goodRecord(1), goodRecord(2)]);
});

test('寫入失敗之後恢復正常：寫進 localStorage，不再用記憶體備份', () => {
  const s = quotaFullStorage();
  saveSettings({ range: 10, ops: 'add', choices: 2, speak: false }, s);
  const healthy = fakeStorage();
  saveSettings({ range: 20, ops: 'sub', choices: 3, speak: false }, healthy);
  assert.deepEqual(loadSettings(healthy), { range: 20, ops: 'sub', choices: 3, speak: false });
  assert.equal(JSON.parse(healthy.data.get(SETTINGS_KEY)).ops, 'sub');
});

test('讀取和寫入都丟例外：這一頁寫過的設定與紀錄仍讀得到', () => {
  const broken = {
    getItem() { throw new Error('SecurityError'); },
    setItem() { throw new Error('SecurityError'); },
  };
  saveSettings({ range: 10, ops: 'sub', choices: 2, speak: true }, broken);
  addRecord(goodRecord(1), broken);
  addRecord(goodRecord(2), broken);
  assert.deepEqual(loadSettings(broken), { range: 10, ops: 'sub', choices: 2, speak: true });
  assert.deepEqual(loadRecords(broken), [goodRecord(1), goodRecord(2)]);
});
