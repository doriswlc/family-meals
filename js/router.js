// js/router.js
import { escapeHtml } from './ui.js';

// ① 路由表：網址 → 「怎麼載入那一頁」
const routes = {
  '/':         () => import('./views/home.js'),
  '/recipes':  () => import('./views/recipes.js'),
  '/plan':     () => import('./views/plan.js'),
  '/shopping': () => import('./views/shopping.js'),
};
const notFound = () => import('./views/not-found.js');

let cleanup = null;   // 上一頁留下的清理函式
let renderId = 0;     // ② 每次切頁都加 1，用來判斷「我是不是最新的那一次」

export function startRouter(container) {
  window.addEventListener('hashchange', () => render(container));
  render(container);
}

async function render(container) {
  const myId = ++renderId;
  const path = location.hash.slice(1) || '/';     // '#/recipes' → '/recipes'
  const load = routes[path] ?? notFound;

  // ③ 離開上一頁前，讓它收拾自己（例如取消計時器、解除監聽）
  if (typeof cleanup === 'function') cleanup();
  cleanup = null;
  updateTabs(path);

  try {
    const view = await load();
    if (myId !== renderId) return;                // ② 已經切到別頁了，放棄這次
    container.innerHTML = '';
    cleanup = await view.render(container);
  } catch (err) {
    console.error(err);
    if (myId !== renderId) return;
    container.innerHTML = `<p class="error">頁面載入失敗：${escapeHtml(err.message)}</p>`;
  }
}

function updateTabs(path) {
  document.querySelectorAll('.tab-bar a').forEach(a => {
    a.classList.toggle('active', a.getAttribute('href') === '#' + path);
  });
}