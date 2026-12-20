// js/views/inventory.js
import { listInventory, saveInventoryItem, deleteInventoryItem,
         listConversions, saveConversion, deleteConversion } from '../api/inventory.js';   // 🔄 15b
import { canonicalName } from '../ingredient-names.js';                                    // 🆕 15b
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
      <section class="card">
        <h2>📏 單位換算</h2>
        <p class="muted">例：去骨雞腿排 1 包 ≈ 2.5 片。填大約的數字就好，換算後會無條件進位。</p>
        <div id="conv-list"></div>
        <form id="conv-form" class="conv-form">
          <input name="convName" required list="stock-names" autocomplete="off" placeholder="食材，例：去骨雞腿排">
          <span>1</span>
          <input name="convUnit" required placeholder="包">
          <span>≈</span>
          <input name="convFactor" type="number" step="any" min="0" inputmode="decimal" required placeholder="2.5">
          <input name="convBase" required placeholder="片">
          <button class="btn">儲存</button>
        </form>
        <p id="conv-msg" class="error"></p>
      </section>
      <dialog id="stock-dialog" class="card"></dialog>
      <datalist id="stock-names"></datalist>
    </div>`;

  const page = container.querySelector('.stock-page');
  const stockEl = page.querySelector('#stock');
  const msgEl = page.querySelector('#msg');
  const dlg = page.querySelector('#stock-dialog');
  let items = [];
  let rules = [];                                   // 🆕 15b
  let suggestions = [];
  const convEl = page.querySelector('#conv-list');  // 🆕 15b

  const reload = async () => {
    try {
      [items, rules] = await Promise.all([listInventory(), listConversions()]);   // 🔄 15b
      stockEl.innerHTML = stockHtml(items, rules);
      convEl.innerHTML = convHtml(rules);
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

    if (btn.dataset.action === 'del-conv') {         // 🆕 15b
      const { name, unit, base } = btn.dataset;
      if (!confirm(`刪除「${name}」1 ${unit} ≈ ? ${base} 這個換算？`)) return;
      try {
        await deleteConversion({ name, unit, base_unit: base });
        await reload();
      } catch (err) {
        msgEl.textContent = err.message;
      }
      return;
    }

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

  // 🆕 15b：新增／修改換算（同一個食材、同兩個單位，再存一次就是修改）
  const convForm = page.querySelector('#conv-form');
  const convMsg = page.querySelector('#conv-msg');
  convForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(convForm);
    const row = {
      name: f.get('convName').trim(),
      unit: f.get('convUnit').trim(),
      base_unit: f.get('convBase').trim(),
      factor: Number(f.get('convFactor')),
    };
    if (row.unit === row.base_unit) { convMsg.textContent = '兩個單位要不一樣'; return; }
    if (!(row.factor > 0)) { convMsg.textContent = '數字要大於 0'; return; }
    try {
      await saveConversion(row);
      convForm.reset();
      convMsg.textContent = '';
      await reload();
    } catch (err) {
      convMsg.textContent = err.message;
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
function stockHtml(items, rules = []) {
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
              ${approxText(i, rules)}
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

// 🆕 15b：「4 包」→「（約 10 片）」；只顯示有直接設定的換算
function approxText(i, rules) {
  if (i.quantity == null) return '';
  const name = canonicalName(i.name);
  const parts = rules
    .filter(r => canonicalName(r.name) === name && r.unit === (i.unit ?? ''))
    .map(r => `${fmtQty(Math.round(i.quantity * r.factor * 10) / 10)} ${escapeHtml(r.base_unit)}`);
  return parts.length ? `<span class="muted">（約 ${parts.join('、')}）</span>` : '';
}

// 🆕 15b：換算清單
function convHtml(rules) {
  if (rules.length === 0) return '<p class="muted">還沒有設定換算。</p>';
  return `<ul class="conv-list">${rules.map(r => `
    <li>
      <span>${escapeHtml(r.name)}：1 ${escapeHtml(r.unit)} ≈ ${fmtQty(r.factor)} ${escapeHtml(r.base_unit)}</span>
      <button type="button" class="btn small" data-action="del-conv"
        data-name="${escapeHtml(r.name)}" data-unit="${escapeHtml(r.unit)}" data-base="${escapeHtml(r.base_unit)}">刪除</button>
    </li>`).join('')}</ul>`;
}