// 長按：齒輪（設定）和 QR Code 按鈕共用同一套。放開、離開、中斷都會取消；按滿 holdMs 才呼叫 onComplete。
// 長按到哪了全放在這裡的 JS 變數，不用 CSS class 當判斷依據。
// 時間、動畫幀都能注入，Node 裡可以用假時鐘測。

export const HOLD_MS = 2000;
export const RING_LENGTH = 226.2; // 進度圈周長（r=36）

// group：同一組長按按鈕共用。active 是正在長按的那一個（兩指同時按，先按的算，後按的不起算）；
// keyHeld 是「鍵盤長按的那次按鍵還沒放開」，視窗打開後用它擋掉按住不放的重複按鍵。
export function createHoldGroup() {
  return { active: null, keyHeld: false };
}
export const defaultGroup = createHoldGroup();

export const isActivateKey = (event) => event.key === 'Enter' || event.key === ' ';

export function createHold({
  group = defaultGroup,
  holdMs = HOLD_MS,
  now = () => performance.now(),
  requestFrame = (fn) => requestAnimationFrame(fn),
  cancelFrame = (id) => cancelAnimationFrame(id),
  canStart = () => true,
  onProgress = () => {},
  onComplete = () => {},
} = {}) {
  let session = null; // { start, frame }

  function finish() {
    if (session) cancelFrame(session.frame);
    session = null;
    if (group.active === api) group.active = null;
  }

  function cancel() {
    const was = session !== null;
    finish();
    if (was) onProgress(0);
  }

  function start() {
    if (session || group.active || !canStart()) return false;
    session = { start: now(), frame: 0 };
    group.active = api;
    const tick = () => {
      if (!session) return;
      const progress = Math.min(1, (now() - session.start) / holdMs);
      onProgress(progress);
      if (progress >= 1) {
        finish();
        onProgress(0);
        onComplete();
      } else {
        session.frame = requestFrame(tick);
      }
    };
    session.frame = requestFrame(tick);
    return true;
  }

  const api = { start, cancel, isHolding: () => session !== null };
  return api;
}

// 把長按接到一個按鈕上：滑鼠／觸控（pointer events）和鍵盤（按住 Enter／空白鍵）。
// ring：進度圈的 SVG circle（寫 strokeDashoffset）；reduceMotion() 為真時進度圈改成四段一格一格跳。
export function attachHold(button, { ring, reduceMotion = () => false, group = defaultGroup, ...holdOptions }) {
  const setRing = (progress) => {
    if (!ring) return;
    const shown = reduceMotion() ? Math.floor(progress * 4) / 4 : progress;
    ring.style.strokeDashoffset = String(RING_LENGTH * (1 - shown));
  };
  const hold = createHold({ ...holdOptions, group, onProgress: setRing });

  button.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    try {
      button.setPointerCapture(event.pointerId);
    } catch {
      /* 沒有 pointer capture 也能用 */
    }
    hold.start();
  });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((name) => button.addEventListener(name, hold.cancel));
  button.addEventListener('contextmenu', (event) => event.preventDefault());

  button.addEventListener('keydown', (event) => {
    if (!isActivateKey(event)) return;
    event.preventDefault(); // 不讓 Enter／空白鍵變成一般的點擊
    if (event.repeat) return; // 按住不放送出的重複事件不重新計時
    if (hold.start()) group.keyHeld = true;
  });
  button.addEventListener('keyup', (event) => {
    if (isActivateKey(event)) hold.cancel();
  });
  button.addEventListener('blur', hold.cancel);

  setRing(0);
  return hold;
}
