// js/wake-lock.js
// 煮菜模式：螢幕不關＋記住正在煮哪一道（換頁、重畫都不會中斷）
import { escapeHtml } from './ui.js';

let lock = null;      // 瀏覽器給的「鎖」；系統放掉時會變回 null
let cooking = null;   // 🔄 正在煮的食譜 { id, name }；null＝沒開煮菜模式（取代原本的 wanted）

export const wakeLockSupported = 'wakeLock' in navigator;

export function cookingRecipe() {
  return cooking;
}

export async function startCooking(recipe) {
  const prev = cooking;
  cooking = { id: recipe.id, name: recipe.name };   // 換煮另一道也可以：直接換掉
  try {
    await acquire();
  } catch (err) {
    cooking = prev;   // 要不到：恢復原狀
    throw new Error(`沒辦法讓螢幕保持開著：${err.message}`);
  }
  drawBar();
}

export function stopCooking() {
  cooking = null;
  lock?.release();
  lock = null;
  drawBar();
}

async function acquire() {
  if (!wakeLockSupported || lock) return;
  lock = await navigator.wakeLock.request('screen');
  lock.addEventListener('release', () => { lock = null; });   // 切到別的 App 時，系統會自動放掉
}

// 切回這個 App 時，如果還在煮，就再要一次
document.addEventListener('visibilitychange', () => {
  if (cooking && document.visibilityState === 'visible') {
    acquire().catch(console.error);
  }
});

// 🆕 畫面下方的小條：在其他頁面也看得到正在煮什麼，點一下回到食譜
function drawBar() {
  let bar = document.querySelector('#cooking-bar');
  if (!cooking) {
    bar?.remove();
    return;
  }
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'cooking-bar';
    bar.addEventListener('click', (e) => {
      if (e.target.closest('[data-stop]')) stopCooking();
    });
    document.body.append(bar);
  }
  bar.innerHTML = `
    <a href="#/recipes/${cooking.id}">🍳 正在煮：${escapeHtml(cooking.name)}</a>
    <button type="button" class="btn small" data-stop>結束</button>`;
  bar.hidden = location.hash === `#/recipes/${cooking.id}`;   // 就在這道食譜頁時不用顯示
}
window.addEventListener('hashchange', drawBar);