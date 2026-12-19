// js/views/inventory.js
import { listInventory, saveInventoryItem, deleteInventoryItem } from '../api/inventory.js';
import { listRecipes } from '../api/recipes.js';
import { ingredientSuggestions } from '../ingredient-names.js';
import { STORAGE_TYPES } from '../constants.js';
import { toISODate, parseISODate } from '../dates.js';
import { setTitle, escapeHtml, fmtQty, shopTabs } from '../ui.js';

export async function render(container) {
  setTitle('庫存');

  // 整頁包在 .stock-page 裡：監聽器掛在它上面，換頁時跟著消失（跟食譜頁一樣）
  container.innerHTML = `
    <div class="stock-page">
      ${shopTabs('stock')}
      <p id="msg" class="error"></p>
      <div class="actions" style="margin: 0 0 12px">
        <button type="button" class="btn primary" data-action="add">＋ 新增庫存</button>
      </div>
      <div id="stock"><p class="muted">載入中…</p></div>
      <dialog id="stock-dialog" class="card"></dialog>
      <datalist id="stock-names"></datalist>
    </div>`;

  const page = container.querySelector('.stock-page');
  const stockEl = page.querySelector('#stock');
  const msgEl = page.querySelector('#msg');
  const dlg = page.querySelector('#stock-dialog');
  let items = [];
  let suggestions = [];

  const reload = async () => {
    try {
      items = await listInventory();
      stockEl.innerHTML = stockHtml(items);
    } catch (err) {
      msgEl.textContent = err.message;
    }
  };
  await reload();

  // 名稱建議：用食譜裡的食材名稱，之後解凍提醒才比對得到。慢一點沒關係，不 await
  listRecipes()
    .then(recipes => {
      suggestions = ingredientSuggestions(recipes);
      page.querySelector('#stock-names').innerHTML =
        suggestions.map(s => `<option value="${escapeHtml(s.name)}">`).join('');
    })
    .catch(console.error);

  page.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const id = btn.closest('[data-id]')?.dataset.id;
    const item = items.find(i => i.id === id);

    if (btn.dataset.action === 'add') openEditor({});
    if (btn.dataset.action === 'edit') openEditor(item);
    if (btn.dataset.action === 'used-up') {
      if (!confirm(`「${item.name}」用完了？`)) return;
      btn.disabled = true;
      try {
        await deleteInventoryItem(id);
        await reload();
      } catch (err) {
        msgEl.textContent = err.message;
        btn.disabled = false;
      }
    }
  });

  // 新增、修改共用同一個對話框（item 是空物件＝新增）
  function openEditor(item) {
    const isNew = !item.id;
    dlg.innerHTML = `
      <form class="form">
        <h2>${isNew ? '新增庫存' : '修改庫存'}</h2>
        <label>名稱 <input name="itemName" required list="stock-names" autocomplete="off" value="${escapeHtml(item.name ?? '')}"></label>
        <div class="inline-row">
          <label class="inline-field">數量
            <input name="quantity" type="number" step="any" min="0" inputmode="decimal" placeholder="可空白" value="${item.quantity ?? ''}">
          </label>
          <label class="inline-field">單位 <input name="unit" value="${escapeHtml(item.unit ?? '')}"></label>
        </div>
        <label class="inline-field">保存
          <select name="storage">
            ${STORAGE_TYPES.map(s => `<option value="${s.value}" ${s.value === (item.storage ?? 'fridge') ? 'selected' : ''}>${s.label}</option>`).join('')}
          </select>
        </label>
        <label class="inline-field">入庫日 <input name="addedAt" type="date" required value="${item.added_at ?? toISODate(new Date())}"></label>
        <p id="dlg-msg" class="error"></p>
        <div class="actions">
          <button class="btn primary">儲存</button>
          <button type="button" class="btn" data-close>取消</button>
        </div>
      </form>`;

    const form = dlg.querySelector('form');

    // 選了名稱、單位還空白 → 帶入食譜最常用的單位（跟 11b 表單一樣）
    form.itemName.addEventListener('change', () => {
      const s = suggestions.find(x => x.name === form.itemName.value.trim());
      if (s?.unit && !form.unit.value) form.unit.value = s.unit;
    });

    form.querySelector('[data-close]').addEventListener('click', () => dlg.close());

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = new FormData(form);
      e.submitter.disabled = true;
      try {
        await saveInventoryItem({
          id: item.id ?? null,
          name: f.get('itemName').trim(),
          quantity: f.get('quantity') === '' ? null : Number(f.get('quantity')),
          unit: f.get('unit').trim() || null,
          storage: f.get('storage'),
          added_at: f.get('addedAt'),
        });
        dlg.close();
        await reload();
      } catch (err) {
        form.querySelector('#dlg-msg').textContent = err.message;   // 失敗：對話框不關，內容還在
        e.submitter.disabled = false;
      }
    });

    dlg.showModal();
  }
}

// 依冷凍／冷藏／常溫分組；每組裡舊的在前面（API 已經照入庫日排好）
function stockHtml(items) {
  if (items.length === 0) {
    return '<section class="card"><p class="muted">庫存是空的。按「＋ 新增庫存」加入家裡現有的食材。</p></section>';
  }
  const today = parseISODate(toISODate(new Date()));   // 今天 00:00，算天數才不會差半天

  return STORAGE_TYPES.map(s => {
    const list = items.filter(i => i.storage === s.value);
    if (list.length === 0) return '';
    return `
      <section class="card">
        <h2>${s.label} <span class="muted">${list.length} 項</span></h2>
        <ul class="stock-list">${list.map(i => {
          const days = Math.round((today - parseISODate(i.added_at)) / 86400000);
          return `
            <li data-id="${i.id}">
              <span class="stock-name">${escapeHtml(i.name)}</span>
              <span class="muted">${i.quantity == null ? '' : fmtQty(i.quantity)} ${escapeHtml(i.unit ?? '')}</span>
              <span class="muted stock-age">${days <= 0 ? '今天' : `${days} 天`}</span>
              ${i.thawed_on ? `<span class="badge">${monthDay(i.thawed_on)} 解凍</span>` : ''}
              <span class="stock-actions">
                <button type="button" class="btn small" data-action="edit">修改</button>
                <button type="button" class="btn small" data-action="used-up">用完了</button>
              </span>
            </li>`;
        }).join('')}</ul>
      </section>`;
  }).join('');
}

// 🆕 14d：'2026-12-19' → '12/19'
function monthDay(iso) {
  const d = parseISODate(iso);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}