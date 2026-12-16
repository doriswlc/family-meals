// js/views/recipes.js
import { listRecipes } from '../api/recipes.js';
import { setTitle, escapeHtml } from '../ui.js';
import { listCourses } from '../api/courses.js';

export async function render(container) {
  setTitle('食譜');
  container.innerHTML = `
    <div class="toolbar">
      <input id="search" type="search" placeholder="搜尋菜名或食材" autocomplete="off">
      <a class="btn primary" href="#/recipes/new">＋ 新增</a>
    </div>
    <div id="course-bar" class="chip-bar"></div>
    <section class="card flush">
      <ul id="recipe-list" class="recipe-list"><li class="muted pad">載入中…</li></ul>
    </section>`;

  let recipes, courses;
  try {
    [recipes, courses] = await Promise.all([listRecipes(), listCourses()]);
  } catch (err) {
    container.querySelector('#recipe-list').innerHTML =
      `<li class="error pad">${escapeHtml(err.message)}</li>`;
    return;
  }

  container.querySelector('#course-bar').innerHTML =
    [{ id: '', name: '全部' }, ...courses].map(c => `
      <button type="button" class="filter-chip ${c.id === '' ? 'active' : ''}" data-id="${c.id}">${escapeHtml(c.name)}</button>`).join('');

  const listEl = container.querySelector('#recipe-list');
  const searchEl = container.querySelector('#search');

  let activeCourse = null;   // 🆕 null = 全部

  const draw = () => {
    const q = searchEl.value.trim().toLowerCase();
    const shown = recipes.filter(r =>
      (!activeCourse || r.recipe_courses.some(c => c.id === activeCourse)) &&   // 條件一：分類
      (!q ||                                                               // 條件二：搜尋
        r.name.toLowerCase().includes(q) ||
        r.recipe_ingredients.some(i => i.name.toLowerCase().includes(q)))
    );

    listEl.innerHTML = shown.length
      ? shown.map(r => `
          <li>
            <a href="#/recipes/${r.id}">
              <strong>${escapeHtml(r.name)}</strong>
              <div class="muted meta">${r.servings} 人份${r.recipe_courses.length ? '・' + r.recipe_courses.map(c => escapeHtml(c.name)).join('、') : ''}</div>
            </a>
          </li>`).join('')
      : `<li class="muted pad">${recipes.length ? '找不到符合的食譜' : '還沒有食譜，按「＋ 新增」開始建立'}</li>`;
  };

  searchEl.addEventListener('input', draw);   // ② 每打一個字就篩選
  // 🆕 點分類按鈕
  container.querySelector('#course-bar').addEventListener('click', (e) => {
    const chip = e.target.closest('.filter-chip');
    if (!chip) return;
    activeCourse = chip.dataset.id || null;   // 「全部」的 data-id 是空字串
    container.querySelectorAll('.filter-chip').forEach(b => b.classList.toggle('active', b === chip));
    draw();
  });
  draw();
}