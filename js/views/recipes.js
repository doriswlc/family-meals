// js/views/recipes.js
import { listRecipes } from '../api/recipes.js';
import { setTitle, escapeHtml } from '../ui.js';

export async function render(container) {
  setTitle('食譜');
  container.innerHTML = `
    <div class="toolbar">
      <input id="search" type="search" placeholder="搜尋菜名或標籤" autocomplete="off">
      <a class="btn primary" href="#/recipes/new">＋ 新增</a>
    </div>
    <section class="card flush">
      <ul id="recipe-list" class="recipe-list"><li class="muted pad">載入中…</li></ul>
    </section>`;

  let recipes;
  try {
    recipes = await listRecipes();
  } catch (err) {
    container.querySelector('#recipe-list').innerHTML =
      `<li class="error pad">${escapeHtml(err.message)}</li>`;
    return;
  }

  const listEl = container.querySelector('#recipe-list');
  const searchEl = container.querySelector('#search');

  // ① 只重畫清單，不動搜尋框
  const draw = () => {
    const q = searchEl.value.trim().toLowerCase();
    const shown = q
      ? recipes.filter(r =>
          r.name.toLowerCase().includes(q) ||
          r.tags.some(t => t.toLowerCase().includes(q)))
      : recipes;

    listEl.innerHTML = shown.length
      ? shown.map(r => `
          <li>
            <a href="#/recipes/${r.id}">
              <strong>${escapeHtml(r.name)}</strong>
              <div class="muted meta">${r.servings} 人份${r.tags.length ? '・' + r.tags.map(escapeHtml).join('、') : ''}</div>
            </a>
          </li>`).join('')
      : `<li class="muted pad">${recipes.length ? '找不到符合的食譜' : '還沒有食譜，按「＋ 新增」開始建立'}</li>`;
  };

  searchEl.addEventListener('input', draw);   // ② 每打一個字就篩選
  draw();
}