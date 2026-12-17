// js/views/public-recipes.js
import { listPublicRecipes, addToLibrary } from '../api/recipes.js';
import { setTitle, escapeHtml } from '../ui.js';

export async function render(container) {
  setTitle('公版食譜');
  container.innerHTML = `
    <div class="toolbar">
      <input id="search" type="search" placeholder="搜尋菜名" autocomplete="off">
      <a class="btn" href="#/recipes">回我的食譜</a>
    </div>
    <p class="muted">各家公開分享的食譜。加入我的食譜庫之後，才能排進菜單。</p>
    <section class="card flush">
      <ul id="public-list" class="recipe-list"><li class="muted pad">載入中…</li></ul>
    </section>`;

  const listEl = container.querySelector('#public-list');
  const searchEl = container.querySelector('#search');

  let recipes;
  try {
    recipes = await listPublicRecipes();
  } catch (err) {
    listEl.innerHTML = `<li class="error pad">${escapeHtml(err.message)}</li>`;
    return;
  }

  const draw = () => {
    const w = searchEl.value.trim().toLowerCase();
    const shown = recipes.filter(r => !w || r.name.toLowerCase().includes(w));
    listEl.innerHTML = shown.length
      ? shown.map(row).join('')
      : `<li class="muted pad">${recipes.length ? '找不到符合的食譜' : '還沒有任何家庭公開食譜'}</li>`;
  };

  // 「＋ 加入」：成功後改記憶體裡的資料，再重畫（不用整頁重新讀取）
  listEl.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-add]');
    if (!btn) return;
    btn.disabled = true;
    try {
      await addToLibrary(btn.dataset.add);
      recipes.find(r => r.id === btn.dataset.add).in_library = true;
      draw();
    } catch (err) {
      alert(err.message);
      btn.disabled = false;
    }
  });

  searchEl.addEventListener('input', draw);
  draw();
}

function row(r) {
  const status = r.is_mine    ? '<span class="badge">我家的</span>'
               : r.in_library ? '<span class="badge">已加入</span>'
               : `<button type="button" class="btn small" data-add="${r.id}">＋ 加入</button>`;
  return `
    <li class="public-row">
      <a href="#/recipes/${r.id}">
        <strong>${escapeHtml(r.name)}</strong>
        <div class="muted meta">${escapeHtml(r.household_name)}・${r.servings} 人份・${r.ingredient_count} 樣食材</div>
      </a>
      ${status}
    </li>`;
}