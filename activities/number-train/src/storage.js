// localStorage：設定與每趟紀錄。
// localStorage 不能用（Safari 私密瀏覽、被停用）或資料壞掉時，一律回預設值、不丟例外。
// 只存遊戲設定和成績數字，不存姓名或任何學生資料。

export const SETTINGS_KEY = 'numberTrain.settings';
export const RECORDS_KEY = 'numberTrain.records';
export const MAX_RECORDS = 200;

export const DEFAULT_SETTINGS = Object.freeze({
  range: 20,
  ops: 'mix',
  choices: 3,
  speak: false,
});

const RANGE_VALUES = [10, 20];
const OPS_VALUES = ['add', 'sub', 'mix'];
const CHOICE_VALUES = [2, 3];
const MAX_COUNT = 999;

// localStorage 不能用或寫不進去（容量滿）時，這一次開著的頁面內還是記得住（重新整理就沒了）。
const memory = new Map();

/** 測試用：清掉記憶體備援。 */
export function resetMemoryFallback() {
  memory.clear();
}

function resolveStorage(storage) {
  if (storage !== undefined) return storage;
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

function readRaw(key, storage) {
  // 這一頁寫入失敗（容量滿等）而留在記憶體的值優先：localStorage 裡的是舊資料。
  // 寫入成功時會把記憶體那份刪掉，所以正常情況不會走到這裡。
  if (memory.has(key)) return memory.get(key);
  const store = resolveStorage(storage);
  if (!store) return memory.has(key) ? memory.get(key) : null;
  try {
    return store.getItem(key);
  } catch {
    return memory.has(key) ? memory.get(key) : null;
  }
}

function writeRaw(key, value, storage) {
  const store = resolveStorage(storage);
  if (store) {
    try {
      store.setItem(key, value);
      memory.delete(key);
      return true;
    } catch {
      // 容量滿了或被禁用：改存記憶體
    }
  }
  memory.set(key, value);
  return false;
}

function parseJson(raw) {
  if (typeof raw !== 'string') return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/** 逐欄檢查，壞的欄位用預設值，其他欄位保留。 */
export function sanitizeSettings(value) {
  const src = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  return {
    range: RANGE_VALUES.includes(src.range) ? src.range : DEFAULT_SETTINGS.range,
    ops: OPS_VALUES.includes(src.ops) ? src.ops : DEFAULT_SETTINGS.ops,
    choices: CHOICE_VALUES.includes(src.choices) ? src.choices : DEFAULT_SETTINGS.choices,
    speak: typeof src.speak === 'boolean' ? src.speak : DEFAULT_SETTINGS.speak,
  };
}

function isCount(n) {
  return Number.isInteger(n) && n >= 0 && n <= MAX_COUNT;
}

/** 一筆紀錄不合格就回 null；合格只留規定的五個欄位。 */
export function sanitizeRecord(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { date, range, ops, firstTryCorrect, hintsUsed } = value;
  if (typeof date !== 'string' || Number.isNaN(Date.parse(date))) return null;
  if (!RANGE_VALUES.includes(range)) return null;
  if (!OPS_VALUES.includes(ops)) return null;
  if (!isCount(firstTryCorrect) || !isCount(hintsUsed)) return null;
  return { date, range, ops, firstTryCorrect, hintsUsed };
}

export function loadSettings(storage) {
  return sanitizeSettings(parseJson(readRaw(SETTINGS_KEY, storage)));
}

/** 回傳實際存下去的設定（已清理過）。 */
export function saveSettings(settings, storage) {
  const clean = sanitizeSettings(settings);
  writeRaw(SETTINGS_KEY, JSON.stringify(clean), storage);
  return clean;
}

/** 由舊到新，最多 MAX_RECORDS 筆；壞掉的資料整份丟掉，壞的單筆略過。 */
export function loadRecords(storage) {
  const parsed = parseJson(readRaw(RECORDS_KEY, storage));
  if (!Array.isArray(parsed)) return [];
  const records = [];
  for (const item of parsed) {
    const clean = sanitizeRecord(item);
    if (clean) records.push(clean);
  }
  return records.slice(-MAX_RECORDS);
}

/** 新增一筆（放在最後），只留最新 MAX_RECORDS 筆。回傳新增後的完整清單；紀錄不合格就不存。 */
export function addRecord(record, storage) {
  const clean = sanitizeRecord(record);
  const records = loadRecords(storage);
  if (!clean) return records;
  records.push(clean);
  const kept = records.slice(-MAX_RECORDS);
  writeRaw(RECORDS_KEY, JSON.stringify(kept), storage);
  return kept;
}
