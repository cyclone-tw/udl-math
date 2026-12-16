// 「這一頁的網址」的算法（純函式）
import test from 'node:test';
import assert from 'node:assert/strict';
import { shareInfo, LOCAL_NOTE } from '../src/share-url.js';

test('網址：帶 ?x=1 或 #abc，只留 origin + pathname', () => {
  assert.deepEqual(shareInfo('https://train.example.org/play/index.html?x=1#abc'), {
    url: 'https://train.example.org/play/index.html',
    isLocal: false,
  });
  assert.equal(shareInfo('https://train.example.org/?x=1').url, 'https://train.example.org/');
  assert.equal(shareInfo('https://train.example.org/#abc').url, 'https://train.example.org/');
  assert.equal(shareInfo('https://train.example.org/a/b?x=1&y=2#z?w').url, 'https://train.example.org/a/b');
  assert.equal(shareInfo('https://train.example.org:8443/a?x=1').url, 'https://train.example.org:8443/a');
  // 帳號密碼不能跑進 QR Code
  assert.equal(shareInfo('https://user:pw@train.example.org/a?x=1').url, 'https://train.example.org/a');
});

test('網址：localhost、127.0.0.1、::1、file: 都算本機網址（QR 照樣有網址）', () => {
  for (const href of [
    'http://localhost:3000/?x=1',
    'http://LOCALHOST:3000/',
    'http://127.0.0.1:3000/index.html#a',
    'http://127.1.2.3/',
    'http://[::1]:3000/',
    'http://train.localhost:3000/',
    'file:///Users/x/game/index.html?y=2#z',
  ]) {
    const info = shareInfo(href);
    assert.equal(info.isLocal, true, href);
    assert.ok(info.url.length > 0 && !/[?#]/.test(info.url), `${href} → ${info.url}`);
  }
  assert.equal(shareInfo('http://localhost:3000/?x=1').url, 'http://localhost:3000/');
  assert.equal(shareInfo('http://127.0.0.1:3000/index.html#a').url, 'http://127.0.0.1:3000/index.html');
  assert.equal(shareInfo('file:///Users/x/game/index.html?y=2#z').url, 'file:///Users/x/game/index.html');
  assert.equal(LOCAL_NOTE, '這是本機網址，其他裝置掃不到');
});

test('網址：區域網路、Tailscale、一般網域不算本機（別的裝置掃得到）', () => {
  for (const href of ['http://192.168.1.20:3000/', 'http://100.101.102.103:3000/', 'https://localhost.example.com/', 'https://notlocalhost/']) {
    assert.equal(shareInfo(href).isLocal, false, href);
  }
});

test('網址：中文路徑會編成 %XX，整串都是 ASCII（QR 內容不會變成亂碼）', () => {
  const { url } = shareInfo('https://train.example.org/數字小火車/index.html?a=中文');
  assert.match(url, /^[\x21-\x7e]+$/);
  assert.equal(url, 'https://train.example.org/%E6%95%B8%E5%AD%97%E5%B0%8F%E7%81%AB%E8%BB%8A/index.html');
});

test('網址：很長的網址（200 個字）照樣算得出來', () => {
  const long = `https://train.example.org/${'a'.repeat(200)}?x=1#y`;
  const { url } = shareInfo(long);
  assert.equal(url, `https://train.example.org/${'a'.repeat(200)}`);
});

test('網址：不是正常網址時不丟錯，並且切掉 ? 和 #', () => {
  assert.equal(shareInfo('not a url?x=1#y').url, 'not a url');
  assert.equal(shareInfo('').url, '');
  assert.equal(shareInfo(undefined).url, '');
});
