// QR Code：格子與 SVG（純函式）。實際「掃得出來」要用瀏覽器的 BarcodeDetector 解碼驗證（見 [done] 回報）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildQr, qrToSvg, QUIET_ZONE, ERROR_LEVEL } from '../src/qr.js';
import { shareInfo } from '../src/share-url.js';

const here = dirname(fileURLToPath(import.meta.url));

test('vendor 的 qrcode-generator.js 一個字都沒改（sha256 與 udl-learning 收編的相同）、MIT 檔頭還在', () => {
  const text = readFileSync(resolve(here, '../src/vendor/qrcode-generator.js'));
  assert.equal(createHash('sha256').update(text).digest('hex'), 'c2af8686c9a853934ea4801c8c5c0379d499f9f713927f9c648b315b3ad70fd7');
  const head = text.toString('utf8').slice(0, 900);
  assert.match(head, /qrcode-generator@1\.4\.4/);
  assert.match(head, /Licensed under the MIT license/);
});

test('格子數符合 QR 規格：邊長 = 17 + 4 × 版本，版本自動選，錯誤修正 M', () => {
  assert.equal(ERROR_LEVEL, 'M');
  for (const text of ['http://localhost:3000/', `https://train.example.org/${'a'.repeat(200)}`]) {
    const { size, modules } = buildQr(text);
    assert.equal((size - 17) % 4, 0, `size ${size}`);
    const version = (size - 17) / 4;
    assert.ok(version >= 1 && version <= 40);
    assert.equal(modules.length, size);
    assert.ok(modules.every((row) => row.length === size));
  }
  // 版本自動變大：短網址比 200 字長的網址版本小
  assert.ok(buildQr('http://a.b/').size < buildQr(`https://train.example.org/${'a'.repeat(200)}`).size);
});

test('三個定位圖樣（左上、右上、左下）的 7×7 黑框／白框／3×3 黑心都對', () => {
  const { size, modules } = buildQr('https://train.example.org/index.html');
  for (const [r0, c0] of [[0, 0], [0, size - 7], [size - 7, 0]]) {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const ring = r === 0 || r === 6 || c === 0 || c === 6;
        const core = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        assert.equal(modules[r0 + r][c0 + c], ring || core, `定位圖樣 (${r0},${c0}) 的 (${r},${c})`);
      }
    }
  }
});

test('SVG：黑點白底、四周留 4 格空白、黑點數量和格子一致、不連外部資源', () => {
  assert.equal(QUIET_ZONE, 4);
  const qr = buildQr('http://localhost:3000/');
  const svg = qrToSvg(qr);
  const total = qr.size + 8;
  assert.ok(svg.includes(`viewBox="0 0 ${total} ${total}"`));
  assert.match(svg, /<rect width="\d+" height="\d+" fill="#ffffff"\/>/);
  assert.match(svg, /fill="#000000"/);
  const dark = qr.modules.flat().filter(Boolean).length;
  assert.equal((svg.match(/h1v1h-1z/g) || []).length, dark);
  // 每個黑點的座標都在留白之內（x、y ∈ [4, size+3]）
  for (const m of svg.matchAll(/M(\d+) (\d+)h1v1h-1z/g)) {
    assert.ok(+m[1] >= 4 && +m[1] <= qr.size + 3 && +m[2] >= 4 && +m[2] <= qr.size + 3, m[0]);
  }
  assert.ok(!/(?:href|src)=/.test(svg));
  assert.match(svg, /aria-hidden="true"/); // 替代文字放在外面的 role="img" 容器上
});

test('三種網址（localhost／file:／200 字長網址）都畫得出來，不報錯，內容就是 shareInfo 算出的網址', () => {
  for (const href of [
    'http://localhost:3000/?x=1',
    'file:///Users/x/game/index.html#a',
    `https://train.example.org/${'b'.repeat(200)}?x=1`,
  ]) {
    const { url } = shareInfo(href);
    const svg = qrToSvg(buildQr(url));
    assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'), href);
  }
});

test('塞不進 QR Code 的超長文字會丟錯（main.js 接住後只顯示文字網址）', () => {
  assert.throws(() => buildQr('x'.repeat(5000)));
});
