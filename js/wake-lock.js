// js/wake-lock.js
// 煮菜模式：請手機不要自動關螢幕（Screen Wake Lock API）

let lock = null;      // 瀏覽器給的「鎖」；系統放掉時會變回 null
let wanted = false;   // 使用者有沒有開煮菜模式

export const wakeLockSupported = 'wakeLock' in navigator;

export function isScreenKeptOn() {
  return wanted;
}

export async function keepScreenOn() {
  wanted = true;
  try {
    await acquire();
  } catch (err) {
    wanted = false;   // 要不到（例如手機省電模式）：當作沒開
    throw new Error(`沒辦法讓螢幕保持開著：${err.message}`);
  }
}

export function releaseScreen() {
  wanted = false;
  lock?.release();
  lock = null;
}

async function acquire() {
  if (!wakeLockSupported || lock) return;
  lock = await navigator.wakeLock.request('screen');
  lock.addEventListener('release', () => { lock = null; });   // 切到別的 App 時，系統會自動放掉
}

// 切回這個頁面時，如果還在煮菜模式，就再要一次
document.addEventListener('visibilitychange', () => {
  if (wanted && document.visibilityState === 'visible') {
    acquire().catch(console.error);
  }
});