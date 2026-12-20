// js/views/shopping.js
import { listSlots } from '../api/plan.js';
import { listRecentChangesByOthers } from '../api/recipes.js';
import { saveSubChoice, clearSubChoice } from '../api/sub-choices.js';
import { listItems, replacePlanItems, addItem, setStatus, deleteItem, subscribeItems } from '../api/shopping.js';
import { canonicalName } from '../ingredient-names.js';   // 🆕 14e
import { buildShoppingList } from '../shopping.js';
import { INGREDIENT_CATEGORIES, STORAGE_TYPES } from '../constants.js';
import { stockItems, listStoragePrefs, listInventory, listConversions } from '../api/inventory.js';   // 🔄 15b
import { sumIn } from '../units.js';                                                                // 🆕 15b
import { toISODate, parseISODate, addDays, startOfWeek, formatDay } from '../dates.js';
import { setTitle, escapeHtml, fmtQty, shopTabs } from '../ui.js';
import { state } from '../auth.js';                   // 🆕
import { readJSON, writeJSON } from '../storage.js';  // 🆕
import { loadWeekData } from '../week-data.js';   // 🆕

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
    ${shopTabs('list')}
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
      <button id="stock-btn" class="btn" hidden>📦 整理入庫</button>
      <dialog id="stock-in-dialog" class="card"></dialog>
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
  // 🆕 14b：有「已勾選、還沒整理」的項目，才顯示整理入庫（離線時不能入庫）
  const stockBtn = container.querySelector('#stock-btn');
  const updateStockBtn = (readonly) => {
    const n = items.filter(i => i.status === 'bought' && !i.stocked).length;
    stockBtn.hidden = readonly || n === 0;
    stockBtn.textContent = `📦 整理入庫（${n}）`;
  };
  const cacheKey = `family-meals:shopping:${state.household.id}:${fromISO}`;   // 🆕 哪一家、哪一週

  const reload = async () => {
    try {
      // 🔄 14e：庫存一起讀；庫存讀不到不影響清單，當作空的
      const [list, stock, rules] = await Promise.all([
        listItems(fromISO),
        listInventory().catch(() => []),
        listConversions().catch(() => []),       // 🆕 15b
      ]);
      items = list;
      writeJSON(cacheKey, items);                // 讀到了就存一份
      listEl.innerHTML = renderList(items, false, groupStock(stock), rules);
      updateStockBtn(false);   // 🆕
    } catch (err) {
      const cached = readJSON(cacheKey);         // 🆕 讀不到：改用上次存的
      if (!cached) {
        msgEl.textContent = err.message;
        return;
      }
      items = cached;
      msgEl.textContent = '目前離線，顯示的是上次讀取的清單，暫時不能勾選。';
      listEl.innerHTML = renderList(items, true);
      updateStockBtn(true);    // 🆕 離線：隱藏
    }
  };
  await reload();
  showChanges(container.querySelector('#changes'), fromISO, toISO);   // 🆕 不用 await：提示晚一點出現沒關係

  const loadWeek = () => loadWeekData(fromISO, toISO);   // 🔄 搬到 week-data.js，首頁也會用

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

  // ── ① 勾選：樂觀更新（🔄 14e：改用 status）──
  listEl.addEventListener('change', async (e) => {
    const cb = e.target.closest('input[data-id]');
    if (!cb) return;
    const item = items.find(i => i.id === cb.dataset.id);
    const before = item.status;
    const after = cb.checked ? 'bought' : 'todo';
    const li = cb.closest('li');

    item.status = after;                         // 1. 先改畫面
    li.classList.toggle('done', after === 'bought');
    try {
      await setStatus(item.id, after);           // 2. 再寫入資料庫
    } catch (err) {
      item.status = before;                      // 3. 失敗就改回來
      cb.checked = before === 'bought';
      li.classList.toggle('done', before === 'bought');
      msgEl.textContent = `更新失敗：${err.message}`;
    }
  });

  // ── 刪除手動項目、🆕 家裡有／要買 ──
  listEl.addEventListener('click', async (e) => {
    const del = e.target.closest('button[data-delete]');
    const have = e.target.closest('button[data-have]');
    if (!del && !have) return;
    try {
      if (del) await deleteItem(del.dataset.delete);
      else {
        if (have.dataset.warn && !confirm(have.dataset.warn)) return;   // 🆕 14e-2：庫存不夠，再確認一次
        await setStatus(have.dataset.have, have.dataset.value);
      }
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

  // ── 🆕 14b：整理入庫 ──
  const stockDlg = container.querySelector('#stock-in-dialog');

  stockBtn.addEventListener('click', async () => {
    stockBtn.disabled = true;
    try {
      const prefs = await listStoragePrefs();
      openStockIn(items.filter(i => i.status === 'bought' && !i.stocked), prefs);
    } catch (err) {
      msgEl.textContent = err.message;
    }
    stockBtn.disabled = false;
  });

  function openStockIn(list, prefs) {
    stockDlg.innerHTML = stockInHtml(list, prefs);
    const form = stockDlg.querySelector('form');
    form.querySelector('[data-close]').addEventListener('click', () => stockDlg.close());

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const val = (li, name) => li.querySelector(`[name="${name}"]`).value.trim();
      const rows = [...form.querySelectorAll('li[data-id]')].map(li => ({
        id: li.dataset.id,
        name: li.dataset.name,
        quantity: val(li, 'qty') === '' ? null : Number(val(li, 'qty')),
        unit: val(li, 'unit') || null,
        storage: val(li, 'storage'),
      }));
      e.submitter.disabled = true;
      try {
        const count = await stockItems(rows);
        stockDlg.close();
        msgEl.textContent = `已放進庫存 ${count} 項，可以到「庫存」查看。`;
        await reload();
      } catch (err) {
        form.querySelector('.error').textContent = err.message;
        e.submitter.disabled = false;
      }
    });

    stockDlg.showModal();
  }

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

// 🔄 14e：狀態改用 status；stockByName（名稱 → 庫存文字）
function renderList(items, readonly, stockByName = new Map(), rules = []) {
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
      <h2>${escapeHtml(category)}<span class="muted">${list.filter(i => i.status === 'todo').length}／${list.length}</span></h2>
      <ul class="shop-list">
        ${list.map(i => {
          const stock = stockByName.get(canonicalName(i.name));
          const have = i.status === 'have';
          // 🆕 14e-2：庫存夠不夠？同單位、而且每一筆都有記數量，才比得出來
          const unit = i.unit ?? '';
          // 🔄 15b：庫存的各種單位都換成清單的單位再加總（4 包 ≈ 10 片）；有一項換不過去就不比
          const inStock = stock && !stock.unknown && i.quantity != null
            ? sumIn([...stock.byUnit].map(([u, q]) => ({ unit: u, quantity: q })), unit, i.name, rules)
            : undefined;
          const r1 = (x) => Math.round(x * 10) / 10;
          const short = inStock !== undefined && inStock < i.quantity ? r1(i.quantity - inStock) : 0;
          const warn = short
            ? `庫存只有約 ${fmtQty(r1(inStock))} ${unit}，這週需要 ${fmtQty(i.quantity)} ${unit}。\n確定家裡的夠用嗎？`
            : '';
          return `
          <li class="${i.status === 'bought' ? 'done' : ''} ${have ? 'have' : ''}">
            <label>
              <input type="checkbox" data-id="${i.id}" ${i.status === 'bought' ? 'checked' : ''} ${readonly || have ? 'disabled' : ''}>
              <span class="shop-name">${escapeHtml(i.name)}</span>
              <span class="muted">${fmtQty(i.quantity)} ${escapeHtml(i.unit ?? '')}</span>
              ${i.stocked ? '<span class="badge">已入庫</span>' : ''}
              ${have ? '<span class="badge">家裡有</span>' : ''}
            </label>
            ${readonly ? '' : `
              <button type="button" class="btn small" data-have="${i.id}" data-value="${have ? 'todo' : 'have'}"
                data-warn="${have ? '' : escapeHtml(warn)}">
                ${have ? '要買' : '家裡有'}</button>`}
            ${i.source === 'manual' && !readonly
              ? `<button type="button" class="chip-x" data-delete="${i.id}" aria-label="刪除">×</button>`
              : ''}
            ${stock ? `<div class="shop-stock ${short ? 'warn' : 'muted'}">
              庫存：${stock.text}${short ? `　⚠️ 還差 ${fmtQty(short)} ${escapeHtml(unit)}` : ''}</div>` : ''}
          </li>`;
        }).join('')}
      </ul>
    </section>`).join('');
}

// 🔄 14e-2：庫存依名稱分組
// 回傳 Map（名稱 → { text: 「冷凍 12 片、冷藏 2 片」, byUnit: Map(單位 → 合計), unknown: 有沒有沒記數量的 }）
function groupStock(stock) {
  const label = Object.fromEntries(STORAGE_TYPES.map(s => [s.value, s.label]));
  const byName = new Map();
  for (const i of stock) {
    const name = canonicalName(i.name);
    if (!byName.has(name)) byName.set(name, { parts: [], byUnit: new Map(), unknown: false });
    const g = byName.get(name);
    g.parts.push(`${label[i.storage]} ${i.quantity == null ? '有' : `${fmtQty(i.quantity)} ${escapeHtml(i.unit ?? '')}`}`);
    if (i.quantity == null) {
      g.unknown = true;
    } else {
      const unit = i.unit ?? '';
      g.byUnit.set(unit, (g.byUnit.get(unit) ?? 0) + i.quantity);   // 同單位才加在一起
    }
  }
  for (const g of byName.values()) g.text = g.parts.join('、');
  return byName;
}

// 🆕 14b：整理入庫
const STOCK_CHOICES = [...STORAGE_TYPES, { value: 'none', label: '不入庫' }];
const STORAGE_GUESS = { '肉類': 'freezer', '海鮮': 'freezer', '乾貨': 'pantry', '調味料': 'pantry' };

// 預設放哪裡：上次的習慣 → 依分類猜 → 手動加的「其他」（例如衛生紙）不入庫 → 冷藏
function guessStorage(item, prefs) {
  return prefs.get(item.name)
    ?? STORAGE_GUESS[item.category]
    ?? (item.source === 'manual' && item.category === '其他' ? 'none' : 'fridge');
}

function stockInHtml(list, prefs) {
  return `
    <form class="form">
      <h2>整理入庫</h2>
      <p class="muted">買回來的東西放哪裡？數量可以改成實際買的，例如「2 盒」。</p>
      <ul class="stock-in-list">
        ${list.map(i => {
          const chosen = guessStorage(i, prefs);
          return `
            <li data-id="${i.id}" data-name="${escapeHtml(i.name)}">
              <strong>${escapeHtml(i.name)}</strong>${prefs.has(i.name) ? ' <span class="muted">（照上次）</span>' : ''}
              <div class="stock-in-row">
                <input name="qty" type="number" step="any" min="0" inputmode="decimal" placeholder="數量" value="${i.quantity ?? ''}">
                <input name="unit" placeholder="單位" value="${escapeHtml(i.unit ?? '')}">
                <select name="storage">
                  ${STOCK_CHOICES.map(s => `<option value="${s.value}" ${s.value === chosen ? 'selected' : ''}>${s.label}</option>`).join('')}
                </select>
              </div>
            </li>`;
        }).join('')}
      </ul>
      <p class="error"></p>
      <div class="actions">
        <button class="btn primary">入庫</button>
        <button type="button" class="btn" data-close>取消</button>
      </div>
    </form>`;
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