// 畫面與互動。出題、流程、儲存都在別的檔（questions.js、game.js、storage.js），這裡只負責畫出來。

import { formatQuestion, speechText } from './questions.js';
import { createRun, buildHintCells, TRAIN_LENGTH } from './game.js';
import { loadSettings, saveSettings, loadRecords, addRecord } from './storage.js';
import { attachHold, defaultGroup as holdGroup, isActivateKey } from './hold.js';
import { shareInfo, LOCAL_NOTE } from './share-url.js';
import { buildQr, qrToSvg } from './qr.js';
import { createAnswerLock } from './answer-lock.js';

const MOVE_MS = 450;    // 車廂開過去掛上的動畫（≤ 0.6 秒）
const SHAKE_MS = 500;   // 點錯時輕搖（≤ 0.6 秒）
const STATION_LOCK_MS = 500; // 到站畫面剛出現時，保護「再開一班」不被連點或按住的按鍵按到
const ENTER_MS = 300;   // 換題時車廂進場（與 style.css 的 enter 相同）

const $ = (id) => document.getElementById(id);
const els = {
  plate: $('plate'),
  srQuestion: $('sr-question'),
  wagons: $('wagons'),
  stage: $('stage'),
  hint: $('hint'),
  choices: $('choices'),
  station: $('station'),
  stationScore: $('station-score'),
  again: $('again'),
  gear: $('gear'),
  gearRing: $('gear-ring'),
  qrBtn: $('qr-btn'),
  qrRing: $('qr-ring'),
  qrOverlay: $('qr-overlay'),
  qrClose: $('qr-close'),
  qrImg: $('qr-img'),
  qrUrl: $('qr-url'),
  qrLocal: $('qr-local'),
  qrFail: $('qr-fail'),
  replay: $('replay'),
  settings: $('settings'),
  settingsClose: $('settings-close'),
  opts: $('opts'),
  records: $('records'),
};

const reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const reduceMotion = () => reduceMotionQuery.matches;
const speechSupported =
  'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';

let settings = loadSettings();
if (!speechSupported) settings.speak = false;

let run = null;
const answerLock = createAnswerLock(); // 答對換題後的 0.3 秒不接受選答
// 到站後的 0.5 秒「再開一班」不接受點擊：答第 10 題的連點、按住的 Enter 會落在剛出現的按鈕上
const stationLock = createAnswerLock({ lockMs: STATION_LOCK_MS });
let slots = [];
let timers = new Set();

function later(fn, ms) {
  const id = setTimeout(() => {
    timers.delete(id);
    fn();
  }, ms);
  timers.add(id);
  return id;
}
function cancelLater(id) {
  clearTimeout(id);
  timers.delete(id);
}
function clearTimers() {
  timers.forEach(clearTimeout);
  timers.clear();
}

/* ---------- 朗讀 ---------- */

function cancelSpeech() {
  if (!speechSupported) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    /* 朗讀失敗不影響玩 */
  }
}

function speakQuestion() {
  if (!speechSupported || !settings.speak || !run || !run.state.question || run.state.done) return;
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new window.SpeechSynthesisUtterance(speechText(run.state.question));
    utterance.lang = 'zh-TW';
    utterance.rate = 0.9;
    synth.speak(utterance);
  } catch {
    /* 朗讀失敗不影響玩 */
  }
}

function updateReplayButton() {
  els.replay.hidden = !(speechSupported && settings.speak);
}

/* ---------- 火車與題目 ---------- */

function buildSlots() {
  els.wagons.replaceChildren();
  slots = [];
  for (let i = 0; i < TRAIN_LENGTH; i++) {
    const slot = document.createElement('div');
    slot.className = 'slot';
    slot.innerHTML = '<i class="hook"></i><span class="slot-num"></span>';
    els.wagons.appendChild(slot);
    slots.push(slot);
  }
}

function startRun() {
  clearTimers();
  answerLock.reset(); // 新的一班第一題不鎖，「再開一班」後馬上可以點
  stationLock.reset();
  cancelSpeech();
  run = createRun(settings);
  buildSlots();
  els.station.hidden = true;
  els.stage.hidden = false;
  showNextQuestion();
}

function showNextQuestion() {
  const q = run.next();
  els.plate.textContent = formatQuestion(q);
  els.plate.dataset.a = q.a;
  els.plate.dataset.b = q.b;
  els.plate.dataset.op = q.op;
  els.plate.dataset.answer = q.answer;
  els.srQuestion.textContent = speechText(q);
  hideHint();
  renderChoices(q);
  speakQuestion();
}

function renderChoices(q) {
  const cars = q.options.map((value, i) => {
    const car = document.createElement('button');
    car.type = 'button';
    car.className = `car car-${i % 3}`;
    car.dataset.value = String(value);
    car.setAttribute('aria-label', String(value));
    car.innerHTML =
      `<span class="car-body"><span class="car-num">${value}</span></span>` +
      '<span class="wheel w1"></span><span class="wheel w2"></span>';
    return car;
  });
  els.choices.replaceChildren(...cars);
  // 重新播放進場動畫
  els.choices.classList.remove('enter');
  void els.choices.offsetWidth;
  els.choices.classList.add('enter');
  // 進場動畫播完就拿掉，不讓它蓋住之後的搖動、飛行、淡出
  later(() => els.choices.classList.remove('enter'), ENTER_MS + 50);
}

function hideHint() {
  els.hint.classList.add('is-empty');
  els.hint.replaceChildren();
}

function showHint(q) {
  const cells = buildHintCells(q, settings.range);
  const label = document.createElement('div');
  label.className = 'hint-label';
  label.innerHTML =
    q.op === 'add'
      ? `<span class="la">${q.a}</span> + <span class="lb">${q.b}</span>`
      : `<span class="ln">${q.a}</span> − <span class="lg">${q.b}</span><span class="hollow"></span>`;
  const frames = [];
  for (let f = 0; f < cells.length / 10; f++) {
    const frame = document.createElement('div');
    frame.className = 'frame';
    for (const state of cells.slice(f * 10, f * 10 + 10)) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      if (state) {
        const dot = document.createElement('span');
        dot.className = `dot ${state}`;
        cell.appendChild(dot);
      }
      frame.appendChild(cell);
    }
    frames.push(frame);
  }
  els.hint.setAttribute(
    'aria-label',
    q.op === 'add' ? `提示：${q.a} 個圓點加 ${q.b} 個圓點` : `提示：${q.a} 個圓點拿走 ${q.b} 個`,
  );
  els.hint.replaceChildren(label, ...frames);
  els.hint.classList.remove('is-empty');
}

/* ---------- 點車廂 ---------- */

els.choices.addEventListener('click', (event) => {
  const car = event.target.closest('.car');
  // 搖動中的點擊照常計算（第二次點錯就要出提示）；只有正在飛過去的那節不接受點選
  if (!car || !run || car.classList.contains('flying') || answerLock.isLocked()) return;
  // 進場動畫（換題那 0.3 秒）不能和搖動、飛行、淡出同時存在：一互動就先拿掉
  els.choices.classList.remove('enter');
  const result = run.pick(Number(car.dataset.value));
  if (result.type === 'wrong') {
    shakeCar(car);
    if (result.hint) showHint(run.state.question);
  } else if (result.type === 'correct' || result.type === 'arrived') {
    hitchCar(car, result.type === 'arrived');
  }
});

// 鍵盤焦點在車廂上時，按住 Enter／空白鍵送出的重複事件不能一直算成選答
els.choices.addEventListener('keydown', (event) => {
  if (isActivateKey(event) && event.repeat) event.preventDefault();
});

const shakeTimers = new WeakMap();

function shakeCar(car) {
  // 還在搖的時候又點錯：重新搖一次（減少動態時就是重新畫一下虛線外框），計時也重算
  cancelLater(shakeTimers.get(car));
  car.classList.remove('shake');
  void car.offsetWidth;
  car.classList.add('shake');
  shakeTimers.set(car, later(() => car.classList.remove('shake'), SHAKE_MS));
}

function hitchCar(car, arrived) {
  const slot = slots[run.state.hitched - 1];
  const value = car.dataset.value;
  const colorClass = `c${(run.state.hitched - 1) % 3}`;

  const finish = () => {
    slot.classList.add('filled', colorClass);
    slot.querySelector('.slot-num').textContent = value;
    if (arrived) {
      arrive();
    } else {
      answerLock.lock(); // 連點答對的車廂時，第二下不能落到新題的車廂上（減少動態時換題是立刻的）
      showNextQuestion();
    }
  };

  if (reduceMotion()) {
    finish();
    return;
  }

  // 車廂從原位開過去，縮到火車後面那一格的位置
  const from = car.getBoundingClientRect();
  const to = slot.getBoundingClientRect();
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height / 2 - (from.top + from.height / 2);
  const scale = Math.min(to.width / from.width, to.height / from.height);
  els.choices.querySelectorAll('.car').forEach((other) => {
    if (other !== car) other.classList.add('away');
  });
  car.classList.add('flying');
  void car.offsetWidth;
  car.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`;
  later(finish, MOVE_MS);
}

/* ---------- 到站 ---------- */

function arrive() {
  stationLock.lock();
  addRecord(run.record());
  cancelSpeech();
  els.plate.textContent = '到站';
  els.plate.removeAttribute('data-answer');
  els.srQuestion.textContent = `到站了！一次就選對 ${run.state.firstTry} 題`;
  els.stationScore.innerHTML = `一次就選對 <strong>${run.state.firstTry}</strong> 題`;
  els.stage.hidden = true;
  els.station.hidden = false;
  els.again.focus({ preventScroll: true });
}

els.again.addEventListener('click', () => {
  if (stationLock.isLocked()) return; // 剛到站：連點的第二下或重複的按鍵不能直接重開
  startRun();
});
// 按住 Enter／空白鍵答第 10 題：焦點會移到「再開一班」，重複的按鍵不能按到它；放開後重新按才算
els.again.addEventListener('keydown', (event) => {
  if (isActivateKey(event) && event.repeat) event.preventDefault();
});
els.replay.addEventListener('click', speakQuestion);

/* ---------- 視窗（設定、QR Code）：同一時間最多開一個 ---------- */

// 哪個視窗開著、什麼時候開的：都放在這兩個變數，不看畫面上的 class 或 hidden
let openName = null; // null | 'settings' | 'qr'
let openedAt = 0;

const overlays = {
  settings: {
    el: els.settings,
    closeBtn: els.settingsClose,
    trigger: els.gear,
    onOpen: () => openSettingsContent(),
    onClose: () => closeSettingsContent(),
  },
  qr: {
    el: els.qrOverlay,
    closeBtn: els.qrClose,
    trigger: els.qrBtn,
    onOpen: () => openQrContent(),
    onClose: () => {}, // 只是看一眼：不碰題目、進度、紀錄，也不重念題目
  },
};

function openOverlay(name) {
  if (openName) return; // 兩指同時長按也只會開一個
  const o = overlays[name];
  openName = name;
  openedAt = performance.now();
  o.onOpen();
  o.el.hidden = false;
  o.closeBtn.focus({ preventScroll: true });
}

function closeOverlay() {
  if (!openName) return;
  const o = overlays[openName];
  openName = null;
  o.el.hidden = true;
  o.trigger.focus({ preventScroll: true }); // 焦點回到打開它的那顆按鈕
  o.onClose();
}

for (const [name, o] of Object.entries(overlays)) {
  o.closeBtn.addEventListener('click', () => {
    if (openName !== name || performance.now() - openedAt < 400) return; // 長按放開那一下不要誤點到「關閉」
    closeOverlay();
  });
}

// 齒輪、QR 按鈕：同一個長按函式（hold.js），各自接上自己的進度圈和要開的視窗
const holdCommon = { reduceMotion, canStart: () => openName === null };
attachHold(els.gear, { ...holdCommon, ring: els.gearRing, onComplete: () => openOverlay('settings') });
attachHold(els.qrBtn, { ...holdCommon, ring: els.qrRing, onComplete: () => openOverlay('qr') });

// 鍵盤長按的那次按鍵：視窗打開後它的重複事件和放開都不能算成按下「關閉」
document.addEventListener('keyup', (event) => {
  if (!isActivateKey(event)) return;
  if (holdGroup.keyHeld && openName) event.preventDefault(); // 空白鍵的點擊發生在放開那一下
  holdGroup.keyHeld = false;
});

/* ---------- QR Code 視窗 ---------- */

function openQrContent() {
  const { url, isLocal } = shareInfo(window.location.href);
  els.qrUrl.textContent = url;
  els.qrLocal.textContent = LOCAL_NOTE;
  els.qrLocal.hidden = !isLocal;
  let svg = '';
  try {
    svg = qrToSvg(buildQr(url));
  } catch {
    svg = ''; // 網址太長塞不進 QR Code：只顯示文字網址
  }
  els.qrImg.innerHTML = svg;
  els.qrImg.hidden = svg === '';
  els.qrFail.hidden = svg !== '';
  els.qrImg.setAttribute('aria-label', `QR Code，掃描後會打開 ${url}`);
}

/* ---------- 設定畫面 ---------- */

const OPTION_DEFS = [
  { key: 'range', label: '範圍', values: [[10, '10 以內'], [20, '20 以內']] },
  { key: 'ops', label: '題型', values: [['add', '加法'], ['sub', '減法'], ['mix', '加減混合']] },
  { key: 'choices', label: '車廂數', values: [[2, '2 節'], [3, '3 節']] },
  { key: 'speak', label: '朗讀題目', values: [[true, '開'], [false, '關']], needsSpeech: true },
];
const RESTART_KEYS = ['range', 'ops', 'choices'];

let snapshot = null;

function renderOptions() {
  els.opts.replaceChildren();
  for (const def of OPTION_DEFS) {
    if (def.needsSpeech && !speechSupported) continue; // 沒有 speechSynthesis 就不顯示朗讀開關
    const row = document.createElement('div');
    row.className = 'opt-row';
    const label = document.createElement('span');
    label.className = 'opt-label';
    label.id = `opt-${def.key}`;
    label.textContent = def.label;
    const group = document.createElement('div');
    group.className = 'seg';
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-labelledby', label.id);
    for (const [value, text] of def.values) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn';
      button.setAttribute('role', 'radio');
      button.dataset.key = def.key;
      button.dataset.value = String(value);
      button.textContent = text;
      button.setAttribute('aria-checked', String(settings[def.key] === value));
      group.appendChild(button);
    }
    row.append(label, group);
    els.opts.appendChild(row);
  }
}

function formatDate(iso) {
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function renderRecords() {
  const recent = loadRecords().slice(-10).reverse();
  if (recent.length === 0) {
    els.records.innerHTML = '<p class="empty">還沒有紀錄。</p>';
    return;
  }
  const opsText = { add: '加法', sub: '減法', mix: '混合' };
  const table = document.createElement('table');
  table.innerHTML =
    '<thead><tr><th>時間</th><th>範圍</th><th>題型</th><th>一次對</th><th>提示</th></tr></thead>';
  const body = document.createElement('tbody');
  for (const r of recent) {
    const row = document.createElement('tr');
    for (const text of [
      formatDate(r.date),
      String(r.range),
      opsText[r.ops],
      `${r.firstTryCorrect}/${TRAIN_LENGTH}`,
      String(r.hintsUsed),
    ]) {
      const cell = document.createElement('td');
      cell.textContent = text;
      row.appendChild(cell);
    }
    body.appendChild(row);
  }
  table.appendChild(body);
  els.records.replaceChildren(table);
}

function openSettingsContent() {
  snapshot = { ...settings };
  cancelSpeech();
  renderOptions();
  renderRecords();
}

function closeSettingsContent() {
  const changed = RESTART_KEYS.some((key) => settings[key] !== snapshot[key]);
  const speakTurnedOn = settings.speak && !snapshot.speak;
  snapshot = null;
  if (changed) {
    startRun(); // 改了範圍、題型或車廂數：重新開一班（新題目出現時會自己念）
  } else if (speakTurnedOn) {
    speakQuestion(); // 朗讀由關變開：立刻念一次目前的題目（到站後沒有題目，speakQuestion 會略過）
  }
}

els.opts.addEventListener('click', (event) => {
  if (openName !== 'settings' || performance.now() - openedAt < 400) return; // 長按放開那一下不要誤點到設定按鈕
  const button = event.target.closest('button[data-key]');
  if (!button) return;
  const def = OPTION_DEFS.find((d) => d.key === button.dataset.key);
  const [value] = def.values.find(([v]) => String(v) === button.dataset.value);
  settings = { ...settings, [def.key]: value };
  settings = { ...saveSettings(settings), speak: speechSupported && settings.speak };
  renderOptions();
  updateReplayButton();
  const focused = els.opts.querySelector(`button[data-key="${def.key}"][data-value="${button.dataset.value}"]`);
  if (focused) focused.focus({ preventScroll: true });
});

document.addEventListener('keydown', (event) => {
  if (!openName) return;
  if (isActivateKey(event) && (event.repeat || holdGroup.keyHeld)) {
    event.preventDefault(); // 按住不放的重複按鍵不能點到按鈕；放開再按才算
    return;
  }
  if (event.key === 'Escape') {
    closeOverlay();
    return;
  }
  if (event.key === 'Tab') {
    // 視窗開著時，Tab 只在視窗裡繞
    const focusable = [...overlays[openName].el.querySelectorAll('button')];
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
});

/* ---------- 開始 ---------- */

updateReplayButton();
startRun();
