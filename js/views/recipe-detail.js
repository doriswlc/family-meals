// js/views/recipe-detail.js
import { getRecipe, deleteRecipe } from '../api/recipes.js';
import { setTitle, escapeHtml } from '../ui.js';

export async function render(container, params) {
  setTitle('食譜');

  let r;
  try {
    r = await getRecipe(params.id);
  } catch (err) {
    container.innerHTML = `<section class="card"><p class="error">${escapeHtml(err.message)}</p></section>`;
    return;
  }
  if (!r) {
    container.innerHTML = `<section class="card"><p>找不到這份食譜。<a href="#/recipes">回食譜列表</a></p></section>`;
    return;
  }

  setTitle(r.name);
  const steps = (r.steps ?? '').split('\n').map(s => s.trim()).filter(Boolean);   // 一行一個步驟

  container.innerHTML = `
    <section class="card">
      <h2>${escapeHtml(r.name)}</h2>
      <p class="muted">${r.servings} 人份</p>
      ${r.recipe_courses.length ? `<p class="tag-line">${r.recipe_courses.map(c => `<span class="chip">${escapeHtml(c.name)}</span>`).join('')}</p>` : ''}
    </section>

    <section class="card">
      <h2>食材</h2>
      ${r.recipe_ingredients.length
        ? `<ul class="ing-list">${r.recipe_ingredients.map(i => `
            <li>
              <span>${escapeHtml(i.name)}</span>
              <span class="muted">${fmtQty(i.quantity)} ${escapeHtml(i.unit ?? '')}</span>
            </li>`).join('')}</ul>`
        : '<p class="muted">還沒有食材</p>'}
    </section>

    <section class="card">
      <h2>做法</h2>
      ${steps.length
        ? `<ol class="steps">${steps.map(s => `<li>${escapeHtml(s)}</li>`).join('')}</ol>`
        : '<p class="muted">還沒有做法</p>'}
      ${isSafeUrl(r.source_url)
        ? `<p><a href="${escapeHtml(r.source_url)}" target="_blank" rel="noopener noreferrer">查看原始食譜 ↗</a></p>`
        : ''}
    </section>

    <div class="actions">
      <a class="btn primary" href="#/recipes/${r.id}/edit">編輯</a>
      <button id="delete-btn" class="btn danger">刪除</button>
      <a class="btn" href="#/recipes">回列表</a>
    </div>`;

  container.querySelector('#delete-btn').addEventListener('click', async () => {
    if (!confirm(`確定要刪除「${r.name}」嗎？\n菜單裡用到這道菜的地方也會一起移除。`)) return;
    try {
      await deleteRecipe(r.id);
      location.hash = '#/recipes';   // 刪除後回列表
    } catch (err) {
      alert(err.message);
    }
  });
}

// 1.50 → '1.5'、3 → '3'、null → ''
function fmtQty(q) {
  return q == null ? '' : String(Number(q));
}

// 只有 http／https 開頭才做成連結（防止 javascript: 這類網址）
function isSafeUrl(url) {
  return typeof url === 'string' && /^https?:\/\//.test(url);
}