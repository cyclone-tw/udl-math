// 不開瀏覽器就能檢查的「好用標準」：對比、動畫時長、無外部資源、檔案都找得到。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const gameDir = resolve(here, '..');
const read = (p) => readFileSync(resolve(gameDir, p), 'utf8');
const css = read('src/style.css');
const html = read('index.html');
const mainJs = read('src/main.js');

function vars() {
  const root = css.match(/:root\s*{([^}]*)}/)[1];
  const out = {};
  for (const m of root.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) out[m[1]] = m[2];
  return out;
}
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('文字和背景對比 ≥ 4.5:1（逐組算）', () => {
  const v = vars();
  const pairs = [
    // [文字色, 背景色, 說明]
    ['ink', 'paper', '一般文字／算式／數字'],
    ['ink', 'sky-top', '標題（天空背景最深處）'],
    ['ink', 'sky-bottom', '標題（天空背景最淺處）'],
    ['ink-soft', 'sky-top', '「老師設定：長按 2 秒」'],
    ['ink-soft', 'paper', '表格標頭、提示裡的被拿走數字'],
    ['ink-soft', 'sky-bottom', '提示裡的被拿走數字'],
    ['accent', 'sky-top', '到站的題數、提示裡的 a'],
    ['accent', 'sky-bottom', '到站的題數'],
    ['accent', 'paper', '提示裡的 a'],
    ['paper', 'accent', '主要按鈕白字'],
    ['ink', 'car-0', '車廂 0 的數字'],
    ['ink', 'car-1', '車廂 1 的數字'],
    ['ink', 'car-2', '車廂 2 的數字'],
    ['ink', 'note-bg', 'QR 視窗「這是本機網址」提示'],
  ];
  for (const [fg, bg, label] of pairs) {
    assert.ok(v[fg] && v[bg], `style.css 缺少 --${fg} 或 --${bg}`);
    const ratio = contrast(v[fg], v[bg]);
    assert.ok(ratio >= 4.5, `${label}：${v[fg]} 對 ${v[bg]} 只有 ${ratio.toFixed(2)}:1`);
  }
  // 提示裡 b 的數字用的是 #a85a00（不是圓點的亮橘色）
  const lb = css.match(/\.lb\s*{\s*color:\s*(#[0-9a-fA-F]{6})/)[1];
  assert.ok(contrast(lb, v['sky-top']) >= 4.5, `.lb ${lb} 對天空背景不足 4.5`);
});

test('動畫與轉場都在 0.6 秒內', () => {
  const durations = [...css.matchAll(/(?:animation|transition)\s*:[^;]*?(\d*\.?\d+)s/g)].map((m) => Number(m[1]));
  assert.ok(durations.length >= 4, '應該找得到動畫／轉場時長');
  for (const d of durations) assert.ok(d <= 0.6, `動畫 ${d}s 超過 0.6 秒`);
  const move = Number(mainJs.match(/const MOVE_MS = (\d+)/)[1]);
  const shake = Number(mainJs.match(/const SHAKE_MS = (\d+)/)[1]);
  assert.ok(move <= 600 && shake <= 600, `MOVE_MS=${move} SHAKE_MS=${shake}`);
});

test('沒有閃爍：不用 infinite 或多次閃動的動畫', () => {
  assert.ok(!/infinite/.test(css));
});

test('減少動態：prefers-reduced-motion 時把動畫和轉場關掉；JS 也會跳過飛行動畫', () => {
  const block = css.match(/@media \(prefers-reduced-motion: reduce\)\s*{([\s\S]*)}\s*$/);
  assert.ok(block, '找不到 prefers-reduced-motion 區塊');
  assert.match(block[1], /animation:\s*none/);
  assert.match(block[1], /transition:\s*none/);
  assert.match(mainJs, /prefers-reduced-motion: reduce/);
});

test('iPad Safari：touch-action: manipulation、不靠 hover', () => {
  assert.match(css, /touch-action:\s*manipulation/);
  assert.ok(!/:hover/.test(css), '不能靠 hover');
  assert.match(html, /name="viewport"/);
});

test('按鈕與車廂最小 88×88，題目字 ≥ 48px', () => {
  assert.match(css, /\.btn\s*{[^}]*min-width:\s*88px;[^}]*min-height:\s*88px/);
  assert.match(css, /\.hold-btn\s*{[^}]*width:\s*88px;[^}]*height:\s*88px/); // 齒輪和 QR 按鈕共用
  assert.match(css, /\.car\s*{[^}]*min-height:\s*11\d+px/);
  assert.match(css, /--q-size:\s*clamp\(48px/);
});

test('不連外部資源、不用圖片檔', () => {
  for (const [name, text] of [['index.html', html], ['style.css', css], ['main.js', mainJs]]) {
    assert.ok(!/https?:\/\//.test(text.replace(/xmlns='http:\/\/www\.w3\.org\/2000\/svg'/g, '')), `${name} 有外部網址`);
  }
  assert.ok(!/\.(png|jpe?g|gif|webp|woff2?|ttf)\b/i.test(html + css + mainJs));
});

test('index.html 用相對路徑載入，檔案都存在；import 的檔案都存在', () => {
  assert.match(html, /<script type="module" src="src\/main\.js">/);
  assert.match(html, /<link rel="stylesheet" href="src\/style\.css">/);
  for (const p of ['src/main.js', 'src/style.css', 'src/questions.js', 'src/storage.js', 'src/game.js', 'src/hold.js', 'src/qr.js', 'src/share-url.js', 'src/vendor/qrcode-generator.js']) {
    assert.ok(existsSync(resolve(gameDir, p)), `缺少 ${p}`);
  }
  for (const m of mainJs.matchAll(/from '(\.\/[\w.-]+)'/g)) {
    assert.ok(existsSync(resolve(gameDir, 'src', m[1])), `main.js import 找不到 ${m[1]}`);
  }
});

test('畫面上不出現「錯」字、叉叉或紅色警告', () => {
  const code = mainJs.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');
  const visible = html.replace(/<!--[\s\S]*?-->/g, '') + code;
  assert.ok(!/[錯叉✕✗×]/.test(visible.replace(/&times;/g, '×')), '畫面文字含錯／叉');
  const v = vars();
  for (const [name, hex] of Object.entries(v)) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    assert.ok(!(r > 180 && g < 90 && b < 90), `--${name} ${hex} 是紅色系`);
  }
});

test('只存規定的 localStorage 鍵，不存姓名', () => {
  assert.ok(!/localStorage/.test(mainJs), 'main.js 不直接碰 localStorage，一律經過 storage.js');
  const storageCode = read('src/storage.js').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');
  assert.ok(!/name|姓名|student/i.test(storageCode), 'storage.js 程式碼不該出現 name／student');
});

test('進場動畫不能蓋掉搖動／飛行／淡出：fill-mode 只能是 backwards，互動時一律先拿掉 .enter', () => {
  const rule = css.match(/\.choices\.enter \.car\s*{([^}]*)}/);
  assert.ok(rule, '找不到 .choices.enter .car');
  const anim = rule[1].match(/animation:\s*([^;]+);/)[1];
  assert.ok(!/\b(both|forwards)\b/.test(anim), `進場動畫的 fill-mode 會鎖住結尾狀態：${anim}`);
  assert.match(anim, /\bbackwards\b/);
  // 不靠提高權重去壓它：搖動只有一條 .car.shake 規則
  assert.equal((css.match(/\.car\.shake\s*{\s*animation/g) || []).length, 1);
  assert.ok(!/\.choices[^{]*\.car\.shake/.test(css.replace(/@media[\s\S]*$/, '')), '不要用更高權重的 .choices … .car.shake 去蓋');
  // 玩家一點車廂就先把 .enter 拿掉
  const handler = mainJs.match(/els\.choices\.addEventListener\('click'[\s\S]*?\n}\);/)[0];
  assert.match(handler, /classList\.remove\('enter'\)/);
});

test('無障礙：#plate 不在沒有 role 的 div 上用 aria-label；題目文字放在 aria-live 的視覺隱藏區塊', () => {
  const plate = html.match(/<div class="plate"[^>]*>/)[0];
  assert.ok(!/aria-label/.test(plate), `#plate 不能用 aria-label：${plate}`);
  assert.match(plate, /aria-hidden="true"/); // 畫面上的算式不重複念
  assert.match(html, /<p class="sr-only" id="sr-question" aria-live="polite">/);
  assert.match(css, /\.sr-only\s*{[^}]*clip/);
  assert.ok(!/plate\.setAttribute\('aria-label'/.test(mainJs));
  assert.match(mainJs, /srQuestion\.textContent = speechText\(q\)/);
  // 所有寫了 aria-label 的元素都是有意義的角色：button／section／main／dialog 或自己有 role
  for (const m of html.matchAll(/<(\w+)([^>]*\baria-label=[^>]*)>/g)) {
    const ok = ['button', 'section', 'main'].includes(m[1]) || /\brole=/.test(m[2]);
    assert.ok(ok, `<${m[1]}> 用了 aria-label 但沒有角色：${m[0]}`);
  }
});

// ---- 外部審查第一輪（#21）----

test('第 2 條：搖動中的點擊照常計算，只有「正在飛」的車廂不接受點選', () => {
  const handler = mainJs.match(/els\.choices\.addEventListener\('click'[\s\S]*?\n}\);/)[0];
  const guard = handler.match(/if \(!car[^\n]*\) return;/)[0];
  assert.ok(!/shake/.test(guard), `點擊不能因為還在搖動就被吃掉：${guard}`);
  assert.match(guard, /flying/);
  // 還在搖時又點錯：重新搖（先移除再加回），計時重算
  const shake = mainJs.match(/function shakeCar\(car\) {[\s\S]*?\n}/)[0];
  assert.match(shake, /classList\.remove\('shake'\)[\s\S]*offsetWidth[\s\S]*classList\.add\('shake'\)/);
  assert.match(shake, /cancelLater/);
});

test('第 3 條：按住 Enter／空白鍵長按齒輪，設定打開後重複的按鍵不能點到「關閉」', () => {
  // 長按搬到共用的 hold.js 之後，keyHeld 放在長按群組（見 hold.test.js 的行為測試）；這裡只確認視窗層還在擋
  assert.match(read('src/hold.js'), /keyHeld/);
  const keydown = mainJs.match(/document\.addEventListener\('keydown'[\s\S]*?\n}\);/)[0];
  assert.match(keydown, /isActivateKey\(event\) && \(event\.repeat \|\| holdGroup\.keyHeld\)[\s\S]*preventDefault/);
  assert.match(mainJs, /document\.addEventListener\('keyup'[\s\S]*holdGroup\.keyHeld[\s\S]*preventDefault/);
});

test('第 4 條：題目字級受車頭寬度限制（最長的「20 − 20 = ?」放得進銘牌），仍不小於 48px', () => {
  const qsize = css.match(/--q-size:\s*([^;]+);/)[1];
  assert.match(qsize, /^clamp\(48px,/);
  assert.match(qsize, /var\(--engine-w\)/);
  assert.match(css, /\.engine\s*{[^}]*width:\s*var\(--engine-w\)/);
});

test('第 5 條：用 env(safe-area-inset-*) 留安全邊距（iPad 橫放的 home indicator），並有不支援時的備用值', () => {
  const app = css.match(/#app\s*{([^}]*)}/)[1];
  for (const side of ['top', 'right', 'bottom', 'left']) {
    assert.match(app, new RegExp(`env\\(safe-area-inset-${side}\\)`), `#app 缺 ${side}`);
  }
  assert.ok(app.indexOf('padding: 10px 24px 14px') < app.indexOf('env(safe-area-inset-top)'), '備用 padding 要在 env 版本之前');
  const overlay = css.match(/\.overlay\s*{([^}]*)}/)[1];
  assert.match(overlay, /env\(safe-area-inset-bottom\)/);
  assert.match(html, /viewport-fit=cover/);
});

// ---- 第三輪（#25）：QR Code 按鈕 ----

test('QR：齒輪和 QR 按鈕共用同一個長按函式，長按狀態不靠 CSS class', () => {
  const holdJs = read('src/hold.js').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');
  assert.ok(!/classList|className|getAttribute\(['"]class/.test(holdJs), 'hold.js 不能用 class 當狀態');
  assert.equal((mainJs.match(/attachHold\(/g) || []).length, 2, '齒輪與 QR 按鈕各接一次，沒有複製第二套');
  assert.ok(!/requestAnimationFrame|HOLD_MS|RING_LENGTH/.test(mainJs), 'main.js 不再自己實作長按');
  // 哪個視窗開著放在 JS 變數，不是看 hidden／class
  assert.match(mainJs, /let openName = null/);
  assert.ok(!/classList\.(contains|toggle)\('(open|show|active)'\)/.test(mainJs));
});

test('QR：按鈕有 aria-label；視窗是 dialog 且有標題；QR 圖有替代文字；網址文字可換行', () => {
  assert.match(html, /<button id="qr-btn"[^>]*aria-label="顯示 QR Code，長按 2 秒"/);
  assert.match(html, /<div class="dialog qr-dialog" role="dialog" aria-modal="true" aria-labelledby="qr-title">/);
  assert.match(html, /<h2 id="qr-title">/);
  assert.match(html, /<div class="qr-img" id="qr-img" role="img" aria-label="[^"]+">/);
  assert.match(mainJs, /qrImg\.setAttribute\('aria-label'/);
  assert.match(css, /\.qr-url\s*{[^}]*overflow-wrap:\s*anywhere/);
});

test('QR：圖不小於 240px；視窗與長按按鈕沒有動畫或轉場', () => {
  assert.match(css, /--qr-size:\s*clamp\(240px,/);
  for (const sel of ['.overlay', '.dialog', '.qr-dialog', '.qr-img', '.hold-btn', '.ring']) {
    const rule = css.match(new RegExp(`${sel.replace('.', '\\.')}\\s*{([^}]*)}`));
    if (rule) assert.ok(!/animation|transition/.test(rule[1]), `${sel} 不該有動畫或轉場`);
  }
});

test('QR：本機網址提示的文字與顯示邏輯只依 shareInfo().isLocal', () => {
  assert.match(mainJs, /qrLocal\.hidden = !isLocal/);
  assert.match(mainJs, /shareInfo\(window\.location\.href\)/);
});

// ---- 第四輪（#29）：換題後短暫不接受選答 ----

test('連點：點車廂會先看鎖定；只在答對換下一題時鎖，到站與開新一班不鎖；重複的鍵盤事件被擋', () => {
  const handler = mainJs.match(/els\.choices\.addEventListener\('click'[\s\S]*?\n}\);/)[0];
  assert.match(handler.match(/if \(!car[^\n]*\) return;/)[0], /answerLock\.isLocked\(\)/);
  const finish = mainJs.match(/const finish = \(\) => {[\s\S]*?\n  };/)[0];
  assert.match(finish, /arrive\(\);[\s\S]*else {[\s\S]*answerLock\.lock\(\);[\s\S]*showNextQuestion\(\)/, '只有換下一題前才鎖');
  assert.match(mainJs.match(/function startRun\(\) {[\s\S]*?\n}/)[0], /answerLock\.reset\(\)/);
  assert.match(mainJs, /els\.choices\.addEventListener\('keydown'[\s\S]*event\.repeat[\s\S]*preventDefault/);
  const lockLines = mainJs.split('\n').filter((l) => /answerLock/.test(l) && !/^\s*\/\//.test(l));
  assert.ok(lockLines.length >= 4);
  // 鎖定與否由 answerLock.isLocked() 決定；不能拿 class 當鎖（點擊守衛那一行本來就同時看 flying 的 class，那是另一件事）
  assert.ok(!lockLines.some((l) => /classList\.(add|toggle)\([^)]*lock/i.test(l)), '鎖定狀態不靠 class');
});

// ---- 第五輪（#33）：到站那一下的連點／按住的 Enter 不能直接按到「再開一班」----

test('到站：arrive 會鎖「再開一班」，點擊先看鎖，重複的按鍵被擋；startRun 解鎖', () => {
  const st = Number(mainJs.match(/const STATION_LOCK_MS = (\d+)/)[1]);
  assert.ok(st >= 400 && st <= 800, `STATION_LOCK_MS=${st}`);
  assert.match(mainJs, /const stationLock = createAnswerLock\(\{ lockMs: STATION_LOCK_MS \}\)/);
  assert.match(mainJs.match(/function arrive\(\) {[\s\S]*?\n}/)[0], /stationLock\.lock\(\)/);
  const click = mainJs.match(/els\.again\.addEventListener\('click'[\s\S]*?\n}\);/)[0];
  assert.match(click, /if \(stationLock\.isLocked\(\)\) return;[\s\S]*startRun\(\)/);
  assert.match(mainJs, /els\.again\.addEventListener\('keydown'[\s\S]*event\.repeat[\s\S]*preventDefault/);
  assert.match(mainJs.match(/function startRun\(\) {[\s\S]*?\n}/)[0], /stationLock\.reset\(\)/);
});
