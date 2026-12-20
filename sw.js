// sw.js — 一定要放在網站根目錄，才能管到整個網站
const CACHE = 'family-meals-v2';   // ① 版本名稱：改了快取策略或下面的清單時，把 v1 改成 v2

// 安裝時先存起來的檔案（app 的「外殼」）
const PRECACHE = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'js/main.js', 'js/router.js', 'js/auth.js', 'js/supabase.js', 'js/config.js', 'js/shopping.js',
  'js/ui.js', 'js/storage.js', 'js/constants.js', 'js/dates.js', 'js/unsaved.js', 'js/wake-lock.js',
  'js/ingredient-category.js', 'js/ingredient-groups.js', 'js/ingredient-names.js', 'js/food-match.js',
  'js/presence.js', 'js/bento-prep.js','js/views/inventory.js', 'js/api/inventory.js', 'js/thaw.js',
  'js/recipe-text.js', 'js/recipe-diff.js', 'js/api/recipes.js', 'js/api/courses.js', 'js/week-data.js',
  'js/api/notes.js', 'js/api/plan.js', 'js/api/people.js', 'js/api/shopping.js', 'js/views/home.js',
  'js/views/login.js', 'js/views/onboarding.js', 'js/views/not-found.js', 'js/views/shopping.js', 'js/units.js',
  'js/views/plan.js', 'js/views/public-recipes.js', 'js/views/recipes.js', 'js/views/recipe-detail.js',
];

// ── 安裝：把外殼檔案存進快取 ──
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // ② 一個一個存，某個檔案失敗也不影響其他的
    const results = await Promise.allSettled(PRECACHE.map(url => cache.add(url)));
    results.forEach((r, i) => {
      if (r.status === 'rejected') console.warn('[sw] 預先快取失敗：', PRECACHE[i]);
    });
    await self.skipWaiting();   // 不用等舊版關掉，新版立刻接手
  })());
});

// ── 啟用：清掉舊版本的快取 ──
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();   // 已經打開的分頁也立刻由新版接管
  })());
});

// ── 攔截每一個請求，決定怎麼處理 ──
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;            // 寫入類的請求一律不管

  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    event.respondWith(networkFirst(req));             // 自己網站的檔案
  } else if (url.hostname === 'cdn.jsdelivr.net') {
    event.respondWith(staleWhileRevalidate(req));     // supabase-js 套件
  }
  // ③ 其他（Supabase 的資料、Google 登入）不呼叫 respondWith，直接走網路，完全不快取
});

// 先問網路；網路失敗才用快取
async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());   // ④ 順便把最新版存起來
    return res;
  } catch (err) {
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) return cached;
    if (req.mode === 'navigate') {              // 打開網頁時：至少給 index.html
      const shell = await cache.match('index.html');
      if (shell) return shell;
    }
    throw err;
  }
}

// 先給快取（很快），同時在背景更新快取
async function staleWhileRevalidate(req) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(req);
  const network = fetch(req)
    .then(res => { if (res.ok) cache.put(req, res.clone()); return res; })
    .catch(() => cached);
  return cached ?? network;
}