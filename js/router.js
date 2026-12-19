// js/router.js
import { hasUnsavedChanges, clearUnsavedCheck } from './unsaved.js';   // 🆕
import { escapeHtml } from './ui.js';
import { state, loadState } from './auth.js';                     // 🆕

// 🔄 改成陣列：順序很重要，比對時由上往下，第一個符合的就用
const routes = [
  ['/',                 () => import('./views/home.js')],
  ['/recipes',          () => import('./views/recipes.js')],
  ['/recipes/new',      () => import('./views/recipe-form.js')],    // 🆕 一定要在 :id 前面
  ['/recipes/import',   () => import('./views/recipe-import.js')],   // 🆕 一定要在 /recipes/:id 前面
  ['/recipes/public',   () => import('./views/public-recipes.js')],  // 🆕 一定要在 /recipes/:id 前面
  ['/recipes/:id',      () => import('./views/recipe-detail.js')],  // 🆕
  ['/recipes/:id/edit', () => import('./views/recipe-form.js')],    // 🆕 跟 new 共用同一個畫面
  ['/plan',             () => import('./views/plan.js')],
  ['/plan/:week',       () => import('./views/plan.js')],   // 🆕 某一週（該週週日的日期）
  ['/shopping',         () => import('./views/shopping.js')],
  ['/shopping/stock',   () => import('./views/inventory.js')],  // 🆕 一定要在 /shopping/:week 前面
  ['/shopping/:week',   () => import('./views/shopping.js')],   // 🆕
  ['/family',           () => import('./views/family.js')],
  ['/courses',          () => import('./views/courses.js')],   // 🆕
];

// 🆕 把 '/recipes/:id' 這種寫法轉成正規表示式來比對，並取出參數
function matchRoute(path) {
  for (const [pattern, load] of routes) {
    const names = [];
    const regex = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, name) => {
      names.push(name);         // 記住參數名稱，例如 'id'
      return '([^/]+)';         // 換成「一段不含 / 的文字」
    }) + '$');

    const m = path.match(regex);
    if (m) {
      const params = Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(m[i + 1])]));
      return { load, params };
    }
  }
  return null;
}

const notFound       = () => import('./views/not-found.js');
const loginView      = () => import('./views/login.js');          // 🆕
const onboardingView = () => import('./views/onboarding.js');     // 🆕

let container = null;                                             // 🔄 改成模組變數
let cleanup = null;
let renderId = 0;
let currentHash = location.hash;   // 🆕 使用者取消離開時，要把網址改回這裡

export async function startRouter(el) {                           // 🔄 變成 async
  container = el;
  window.addEventListener('hashchange', onHashChange);          // 🔄 先經過檢查，不直接 render
  window.addEventListener('beforeunload', onBeforeUnload);     // 🆕
  window.addEventListener('app:refresh', refresh);                // 🆕 ③
  await refresh();
}

// 🆕 網址的 # 改變時：有未儲存的變更就先問一下
function onHashChange() {
  if (hasUnsavedChanges() && !confirm('有尚未儲存的變更，確定要離開這一頁嗎？')) {
    history.replaceState(null, '', currentHash);   // 把網址改回去，畫面不動
    return;
  }
  render();
}

// 🆕 重新整理、關閉分頁時：交給瀏覽器跳出它自己的提醒
function onBeforeUnload(e) {
  if (hasUnsavedChanges()) {
    e.preventDefault();
    e.returnValue = '';   // 舊版瀏覽器需要這行
  }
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
  if (!state.user)      return { load: loginView, params: {} };
  if (!state.household) return { load: onboardingView, params: {} };
  return matchRoute(path) ?? { load: notFound, params: {} };
}

async function render() {                                         // 🔄 不用再傳 container
  const myId = ++renderId;
  const path = location.hash.slice(1) || '/';
  currentHash = location.hash;   // 🆕 記住現在的位置
  clearUnsavedCheck();           // 🆕 換頁了，上一頁登記的檢查作廢
  const { load, params } = pickView(path);

  document.body.classList.toggle('no-tabs', !state.household);    // 🆕 沒家庭就藏起分頁列

  if (typeof cleanup === 'function') cleanup();
  cleanup = null;
  updateTabs(path);

  try {
    const view = await load();
    if (myId !== renderId) return;
    container.innerHTML = '';
    cleanup = await view.render(container, params);   // 🔄 多傳 params
  } catch (err) {
    console.error(err);
    if (myId !== renderId) return;
    container.innerHTML = `<p class="error">頁面載入失敗：${escapeHtml(err.message)}</p>`;
  }
}

function updateTabs(path) {
  document.querySelectorAll('.tab-bar a').forEach(a => {
    const tab = a.getAttribute('href').slice(1);          // '#/recipes' → '/recipes'
    const active = tab === '/'
      ? path === '/'                                       // 首頁只在完全等於 '/' 時亮
      : path === tab || path.startsWith(tab + '/');        // 其他分頁：本身或子頁面都亮
    a.classList.toggle('active', active);
  });
}