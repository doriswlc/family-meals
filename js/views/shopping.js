// js/views/shopping.js
import { listSlots } from '../api/plan.js';
import { listRecipes, getRecipe, listRecentChangesByOthers } from '../api/recipes.js';
import { listSubDecisions, saveSubChoice, clearSubChoice } from '../api/sub-choices.js';   // 🆕
import { listItems, replacePlanItems, addItem, setChecked, deleteItem, subscribeItems } from '../api/shopping.js';
import { buildShoppingList, collectSubs } from '../shopping.js';
import { INGREDIENT_CATEGORIES } from '../constants.js';
import { toISODate, parseISODate, addDays, startOfWeek, formatDay } from '../dates.js';
import { setTitle, escapeHtml, fmtQty } from '../ui.js';
import { state } from '../auth.js';                   // 🆕
import { readJSON, writeJSON } from '../storage.js';  // 🆕

export async function render(container, params) {
  setTitle('採買');

  const base = params.week ? parseISODate(params.week) : new Date();
  if (!base) {
    container.innerHTML = `<section class="card"><p>日期格式不正確。<a href="#/shopping">回到本週</a></p></section>`;
    return;
  }
  const weekStart = startOfWeek(base);
  const fromISO = toISODate(weekStart);
  const toISO = toISODate(addDays(weekStart, 6));

  container.innerHTML = `
    <div class="week-nav">
      <a class="btn" href="#/shopping/${toISODate(addDays(weekStart, -7))}">‹ 上週</a>
      <a class="btn" href="#/shopping">本週</a>
      <a class="btn" href="#/shopping/${toISODate(addDays(weekStart, 7))}">下週 ›</a>
    </div>
    <p class="week-title">${formatDay(weekStart)} – ${formatDay(addDays(weekStart, 6))}</p>
    <div id="changes"></div>
    <div id="subs"></div>
    <div class="actions" style="margin: 0 0 12px">
      <button id="gen-btn" class="btn primary">從菜單產生／更新</button>
    </div>
    <p id="msg" class="muted"></p>
    <div id="list"><p class="muted">載入中…</p></div>
    <section class="card">
      <form id="add-form" class="add-item">
        <input name="name" required placeholder="手動加一項，例：衛生紙">
        <input name="quantity" type="number" step="any" min="0" inputmode="decimal" placeholder="數量">
        <input name="unit" placeholder="單位">
        <select name="category">
          ${INGREDIENT_CATEGORIES.filter(c => c !== '免採買')
            .map(c => `<option ${c === '其他' ? 'selected' : ''}>${c}</option>`).join('')}
        </select>
        <button class="btn">加入</button>
      </form>
    </section>`;

  const listEl = container.querySelector('#list');
  const msgEl = container.querySelector('#msg');
  let items = [];

  const cacheKey = `family-meals:shopping:${state.household.id}:${fromISO}`;   // 🆕 哪一家、哪一週

  const reload = async () => {
    try {
      items = await listItems(fromISO);
      writeJSON(cacheKey, items);                // 🆕 讀到了就存一份
      listEl.innerHTML = renderList(items, false);
    } catch (err) {
      const cached = readJSON(cacheKey);         // 🆕 讀不到：改用上次存的
      if (!cached) {
        msgEl.textContent = err.message;
        return;
      }
      items = cached;
      msgEl.textContent = '目前離線，顯示的是上次讀取的清單，暫時不能勾選。';
      listEl.innerHTML = renderList(items, true);
    }
  };
  await reload();
  showChanges(container.querySelector('#changes'), fromISO, toISO);   // 🆕 不用 await：提示晚一點出現沒關係

  // 🆕 讀本週菜單、食譜、自製食材的選擇，算出本週用到的自製食材
  const loadWeek = async () => {
    const [slots, recipes, decisions] = await Promise.all([
      listSlots(fromISO, toISO), listRecipes(), listSubDecisions(fromISO)]);
    const recipeById = new Map(recipes.map(r => [r.id, r]));
    const menuIds = [...new Set(slots.flatMap(s => s.recipes.map(r => r.id)))];
    const decide = (id) => decisions.week.get(id) ?? decisions.remembered.get(id);   // 這週的優先

    // 要加入的自製食材如果不在我的食譜庫（例如公版用到、別家的自製食材），補讀它的材料再算一次
    const tried = new Set();
    let subs = collectSubs(menuIds, recipeById, decide);
    for (;;) {
      const missing = subs.filter(s => s.add === true && !recipeById.has(s.id) && !tried.has(s.id));
      if (missing.length === 0) break;
      for (const s of missing) {
        tried.add(s.id);
        try { recipeById.set(s.id, await getRecipe(s.id)); } catch { /* 讀不到就略過 */ }
      }
      subs = collectSubs(menuIds, recipeById, decide);
    }
    return { slots, recipeById, subs, decisions };
  };

  // ── 從菜單產生（🔄 抽成函式：選了自製食材之後也要用）──
  const generate = async () => {
    const { slots, recipeById, subs } = await loadWeek();
    const extraIds = subs.filter(s => s.add === true).map(s => s.id);
    const list = buildShoppingList(slots, new Map(recipeById), extraIds);
    const count = await replacePlanItems(fromISO, list);
    msgEl.textContent = `已依照這週的 ${slots.length} 餐${extraIds.length ? `和 ${extraIds.length} 樣自製食材` : ''}，產生 ${count} 項（手動加的項目不受影響）。`;
    await reload();
  };

  container.querySelector('#gen-btn').addEventListener('click', async (e) => {
    e.target.disabled = true;
    msgEl.textContent = '計算中…';
    try {
      await generate();
    } catch (err) {
      msgEl.textContent = err.message;
    }
    e.target.disabled = false;
  });

  // ── 🆕 自製食材提醒 ──
  const subsEl = container.querySelector('#subs');
  const showSubs = async () => {
    try {
      const { subs, decisions } = await loadWeek();
      subsEl.innerHTML = renderSubs(subs, decisions);
    } catch (err) {
      console.error(err);   // 跟 showChanges 一樣：提醒失敗（例如離線）就不顯示
    }
  };
  showSubs();

  subsEl.addEventListener('click', async (e) => {
    const choose = e.target.closest('[data-sub-add]');
    const reset = e.target.closest('[data-sub-reset]');
    if (!choose && !reset) return;
    e.target.closest('button').disabled = true;
    try {
      if (choose) {
        const li = choose.closest('[data-sub]');
        const remember = li.querySelector('[name="remember"]').checked;
        await saveSubChoice(fromISO, li.dataset.sub, choose.dataset.subAdd === 'true', remember);
      } else {
        await clearSubChoice(fromISO, reset.dataset.subReset);
      }
      // 已經產生過清單：跟著更新（加入或拿掉自製食材的材料）
      if (items.some(i => i.source === 'plan')) await generate();
    } catch (err) {
      msgEl.textContent = err.message;
    } finally {
      await showSubs();     // 不管成功失敗都重畫，按鈕也會恢復
    }
  });

  // ── ① 勾選：樂觀更新 ──
  listEl.addEventListener('change', async (e) => {
    const cb = e.target.closest('input[data-id]');
    if (!cb) return;
    const item = items.find(i => i.id === cb.dataset.id);
    const checked = cb.checked;
    const li = cb.closest('li');

    item.is_checked = checked;              // 1. 先改畫面
    li.classList.toggle('done', checked);
    try {
      await setChecked(item.id, checked);    // 2. 再寫入資料庫
    } catch (err) {
      item.is_checked = !checked;            // 3. 失敗就改回來
      cb.checked = !checked;
      li.classList.toggle('done', !checked);
      msgEl.textContent = `更新失敗：${err.message}`;
    }
  });

  // ── 刪除手動項目 ──
  listEl.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-delete]');
    if (!btn) return;
    try {
      await deleteItem(btn.dataset.delete);
      await reload();
    } catch (err) {
      msgEl.textContent = err.message;
    }
  });

  // ── 手動新增 ──
  const form = container.querySelector('#add-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    try {
      await addItem(fromISO, {
        name: f.get('name').trim(),
        quantity: f.get('quantity') === '' ? null : Number(f.get('quantity')),
        unit: f.get('unit').trim() || null,
        category: f.get('category'),
      });
      form.reset();
      await reload();
    } catch (err) {
      msgEl.textContent = err.message;
    }
  });

  // ── ② 即時同步：家人勾選、新增時，自動重新讀取 ──
  let timer = null;
  const unsubscribe = subscribeItems(fromISO, () => {
    clearTimeout(timer);
    timer = setTimeout(reload, 300);   // ③ 等 0.3 秒內沒有新通知，才重讀一次
  });

  // ④ 離開這一頁時：取消訂閱、取消還沒執行的重讀
  return () => {
    clearTimeout(timer);
    unsubscribe();
  };
}

function renderList(items, readonly) {
  if (items.length === 0) {
    return `<section class="card"><p class="muted">這週還沒有採買項目。按「從菜單產生／更新」，或在下面手動加入。</p></section>`;
  }

  // 依分類分組，分類照 INGREDIENT_CATEGORIES 的順序
  const order = Object.fromEntries(INGREDIENT_CATEGORIES.map((c, i) => [c, i]));
  const groups = new Map();
  for (const i of items) {
    if (!groups.has(i.category)) groups.set(i.category, []);
    groups.get(i.category).push(i);
  }
  const sorted = [...groups].sort((a, b) => (order[a[0]] ?? 99) - (order[b[0]] ?? 99));

  return sorted.map(([category, list]) => `
    <section class="card shop-group">
      <h2>${escapeHtml(category)}<span class="muted">${list.filter(i => !i.is_checked).length}／${list.length}</span></h2>
      <ul class="shop-list">
        ${list.map(i => `
          <li class="${i.is_checked ? 'done' : ''}">
            <label>
              <input type="checkbox" data-id="${i.id}" ${i.is_checked ? 'checked' : ''} ${readonly ? 'disabled' : ''}>
              <span class="shop-name">${escapeHtml(i.name)}</span>
              <span class="muted">${fmtQty(i.quantity)} ${escapeHtml(i.unit ?? '')}</span>
            </label>
            ${i.source === 'manual' && !readonly
              ? `<button type="button" class="chip-x" data-delete="${i.id}" aria-label="刪除">×</button>`
              : ''}
          </li>`).join('')}
      </ul>
    </section>`).join('');
}

// 🆕 自製食材提醒：還沒決定的給兩個按鈕；決定過的留一行小字，可以修改
function renderSubs(subs, decisions) {
  if (subs.length === 0) return '';
  const pending = subs.filter(s => s.add === undefined);
  const decided = subs.filter(s => s.add !== undefined);
  const usedBy = (s) => `<span class="muted">（${[...s.usedBy].map(escapeHtml).join('、')}用到）</span>`;

  return `
    <section class="card notice">
      ${pending.length ? `
        <p><strong>本週菜單用到 ${pending.length} 樣自製食材，還沒排進菜單</strong></p>
        <ul class="sub-ask">
          ${pending.map(s => `
            <li data-sub="${s.id}">
              <div><a href="#/recipes/${s.id}">${escapeHtml(s.name)}</a>${usedBy(s)}</div>
              <div class="actions">
                <button type="button" class="btn small" data-sub-add="false">不需要列入採買清單</button>
                <button type="button" class="btn small primary" data-sub-add="true">請加入採買清單</button>
              </div>
              <label class="pick"><input type="checkbox" name="remember"> 記住我的選擇（以後自動照做）</label>
            </li>`).join('')}
        </ul>` : ''}
      ${decided.length ? `
        <p class="muted">自製食材：${decided.map(s => `
          ${escapeHtml(s.name)} ${s.add ? '加入採買' : '不列入'}${decisions.week.has(s.id) ? '（這週）' : '（已記住）'}
          <button type="button" class="link-btn" data-sub-reset="${s.id}">修改</button>`).join('、')}</p>` : ''}
    </section>`;
}

// 🆕 本週菜單裡，最近 7 天被別家修改過的公版
async function showChanges(el, fromISO, toISO) {
  try {
    const slots = await listSlots(fromISO, toISO);
    const ids = [...new Set(slots.flatMap(s => s.recipes.map(r => r.id)))];
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const changes = await listRecentChangesByOthers(ids, since);

    // 同一道菜可能被改好幾次：已經是新 → 舊，所以每道菜只留第一筆（最新的）
    const latest = new Map();
    for (const c of changes) {
      if (!latest.has(c.recipe_id)) latest.set(c.recipe_id, c);
    }
    if (latest.size === 0) return;

    el.innerHTML = `
      <section class="card notice">
        <p><strong>本週菜單裡有 ${latest.size} 道公版，最近 7 天被別家修改過</strong></p>
        <ul>
          ${[...latest.values()].map(c => `
            <li>
              <a href="#/recipes/${c.recipe_id}">${escapeHtml(c.recipes?.name ?? '（食譜）')}</a>
              <span class="muted">${fmtMonthDay(c.revised_at)} ${escapeHtml(c.editor_name ?? '')}（${escapeHtml(c.household_name ?? '')}）</span>
            </li>`).join('')}
        </ul>
        <p class="muted">可以點進去看改了什麼。如果採買清單是在修改之前產生的，記得再按一次「從菜單產生／更新」。</p>
      </section>`;
  } catch (err) {
    console.error(err);   // 提示只是輔助：失敗（例如離線）就不顯示，不影響採買清單
  }
}

function fmtMonthDay(iso) {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}