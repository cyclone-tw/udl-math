// QR Code：用 vendor/qrcode-generator.js（MIT，原封不動）算出格子，再自己組成 SVG。
// 純函式，不碰 DOM；畫面由 main.js 把 SVG 字串放進視窗。不連外部服務。

import qrcode from './vendor/qrcode-generator.js';

export const ERROR_LEVEL = 'M'; // 錯誤修正等級
export const QUIET_ZONE = 4;    // 四周留白的格數（QR 規格要求至少 4 格）

// 回傳 { size, modules }：modules[r][c] 為 true 代表黑點。文字太長塞不下時 throw。
export function buildQr(text) {
  const qr = qrcode(0, ERROR_LEVEL); // 0 = 版本自動選
  qr.addData(String(text));
  qr.make();
  const size = qr.getModuleCount();
  const modules = [];
  for (let r = 0; r < size; r++) {
    const row = [];
    for (let c = 0; c < size; c++) row.push(qr.isDark(r, c));
    modules.push(row);
  }
  return { size, modules };
}

// 黑點白底，一格 = SVG 座標 1。四周留 quiet 格白邊。
// width／height 不寫死，由外面的 CSS 決定大小；shape-rendering 讓邊緣對齊像素不糊。
export function qrToSvg({ size, modules }, quiet = QUIET_ZONE) {
  const total = size + quiet * 2;
  let d = '';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r][c]) d += `M${c + quiet} ${r + quiet}h1v1h-1z`;
    }
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" ` +
    'shape-rendering="crispEdges" aria-hidden="true" focusable="false">' +
    `<rect width="${total}" height="${total}" fill="#ffffff"/>` +
    `<path d="${d}" fill="#000000"/></svg>`
  );
}
