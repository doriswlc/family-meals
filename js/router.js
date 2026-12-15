// js/router.js
import { escapeHtml } from './ui.js';
import { state, loadState } from './auth.js';                     // 🆕

const routes = {
  '/':         () => import('./views/home.js'),
  '/recipes':  () => import('./views/recipes.js'),
  '/plan':     () => import('./views/plan.js'),
  '/shopping': () => import('./views/shopping.js'),
  '/family':   () => import('./views/family.js'),    // 🆕
};
const notFound       = () => import('./views/not-found.js');
const loginView      = () => import('./views/login.js');          // 🆕
const onboardingView = () => import('./views/onboarding.js');     // 🆕

let container = null;                                             // 🔄 改成模組變數
let cleanup = null;
let renderId = 0;

export async function startRouter(el) {                           // 🔄 變成 async
  container = el;
  window.addEventListener('hashchange', render);
  window.addEventListener('app:refresh', refresh);                // 🆕 ③
  await refresh();
}

// 🆕 重新讀取登入狀態，再重畫畫面
async function refresh() {
  try {
    await loadState();
  } catch (err) {
    console.error(err);
    container.innerHTML = `<p class="error">讀取帳號資料失敗：${escapeHtml(err.message)}</p>`;
    return;
  }
  render();
}

// 🆕 ④ 決定要顯示哪一頁（守門員）
function pickView(path) {
  if (!state.user)      return loginView;
  if (!state.household) return onboardingView;
  return routes[path] ?? notFound;
}

async function render() {                                         // 🔄 不用再傳 container
  const myId = ++renderId;
  const path = location.hash.slice(1) || '/';
  const load = pickView(path);                                    // 🔄

  document.body.classList.toggle('no-tabs', !state.household);    // 🆕 沒家庭就藏起分頁列

  if (typeof cleanup === 'function') cleanup();
  cleanup = null;
  updateTabs(path);

  try {
    const view = await load();
    if (myId !== renderId) return;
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