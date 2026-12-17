// js/views/recipes.js
import { listRecipes } from '../api/recipes.js';
import { setTitle, escapeHtml } from '../ui.js';
import { listCourses } from '../api/courses.js';

export async function render(container) {
  setTitle('食譜');
  container.innerHTML = `
    <div class="toolbar">
      <input id="search" type="search" placeholder="搜尋菜名或食材，多個用空格分開" autocomplete="off">
      <a class="btn primary" href="#/recipes/new">＋ 新增</a>
      <a class="btn" href="#/recipes/import">貼上匯入</a>
      <a class="btn" href="#/recipes/public">公版食譜</a>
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
    // 「雞腿排 洋蔥」→ ['雞腿排', '洋蔥']
    const words = searchEl.value.trim().toLowerCase().split(/[\s、,，]+/).filter(Boolean);

    const matches = (r, w) =>
      r.name.toLowerCase().includes(w) ||
      r.recipe_ingredients.some(i => i.name.toLowerCase().includes(w));

    const scored = recipes
      .filter(r => !activeCourse || r.recipe_courses.some(c => c.id === activeCourse))   // 條件一：分類
      .map(r => ({ r, hits: words.filter(w => matches(r, w)).length }))                  // 算出符合幾個
      .filter(x => words.length === 0 || x.hits > 0)                                    // 條件二：至少符合一個
      .sort((a, b) => b.hits - a.hits);                                                  // 符合越多越前面

    const shown = scored.map(x => x.r);
    const hitsOf = new Map(scored.map(x => [x.r.id, x.hits]));

    listEl.innerHTML = shown.length
      ? shown.map(r => `
          <li>
            <a href="#/recipes/${r.id}">
              <strong>${escapeHtml(r.name)}</strong>
              <div class="muted meta">
                ${r.servings} 人份${r.recipe_courses.length ? '・' + r.recipe_courses.map(c => escapeHtml(c.name)).join('、') : ''}
                ${r.mine ? (r.is_public ? '・已公開' : '') : '・公版'}
                ${words.length > 1 ? `・符合 ${hitsOf.get(r.id)}／${words.length}` : ''}
              </div>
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