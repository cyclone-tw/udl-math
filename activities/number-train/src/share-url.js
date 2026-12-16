// 「這一頁的網址」怎麼算：只留 協定＋主機＋路徑，不含 ? 後面的參數和 # 後面的片段。純函式，不碰 DOM，Node 也能測。

const LOCAL_HOST = /^(localhost|.+\.localhost|127(\.\d{1,3}){3}|0\.0\.0\.0|\[::1?\]|::1?)$/i;

// 不是正常網址（例如空字串）時的退路：切掉 ? 和 # 之後原樣用
function stripQueryAndHash(href) {
  return String(href ?? '').split('#')[0].split('?')[0];
}

// href：目前頁面的完整網址（瀏覽器裡就是 location.href）。
// 回傳 { url, isLocal }：url 給 QR Code 和文字用；isLocal 為 true 時要註明「其他裝置掃不到」。
export function shareInfo(href) {
  let parsed;
  try {
    parsed = new URL(String(href));
  } catch {
    return { url: stripQueryAndHash(href), isLocal: false };
  }
  // file: 的 origin 是 "null"，所以不用 origin，自己用 協定＋主機＋路徑 組
  const url = `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
  const isLocal = parsed.protocol === 'file:' || LOCAL_HOST.test(parsed.hostname);
  return { url, isLocal };
}

export const LOCAL_NOTE = '這是本機網址，其他裝置掃不到';
