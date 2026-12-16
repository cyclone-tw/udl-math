// 換題後短暫不接受選答：答對的車廂一連點，第二下不能落到新題的車廂上。
// 狀態放在這裡的 JS 變數（時間點），不看畫面上的 class。時鐘可以注入，Node 裡用假時鐘測。

export const LOCK_MS = 300; // 比連點的間隔（約 80–250ms）長，又短到孩子讀完新題才點時不會覺得沒反應

export function createAnswerLock({ lockMs = LOCK_MS, now = () => performance.now() } = {}) {
  let until = 0;
  return {
    lock() {
      until = now() + lockMs;
    },
    reset() {
      until = 0;
    },
    isLocked() {
      return now() < until;
    },
  };
}
