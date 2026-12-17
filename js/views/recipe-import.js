// js/views/recipe-import.js
import { parseRecipeText } from '../recipe-text.js';
import { listRecipes, saveRecipe } from '../api/recipes.js';
import { listCourses } from '../api/courses.js';
import { setTitle, escapeHtml, fmtQtyRange } from '../ui.js';

export function render(container) {
  setTitle('貼上匯入');
  container.innerHTML = `
    <section class="card form">
      <label>貼上 Muse 依模版整理好的食譜文字
        <textarea id="paste" rows="10" placeholder="菜名：番茄炒蛋&#10;份量：2&#10;…"></textarea>
      </label>
      <div class="actions" style="margin-top: 0">
        <button id="parse-btn" class="btn primary">解析預覽</button>
        <a class="btn" href="#/recipes">取消</a>
      </div>
    </section>
    <div id="import-area"></div>`;

  const area = container.querySelector('#import-area');

  container.querySelector('#parse-btn').addEventListener('click', async () => {
    area.innerHTML = '<p class="muted">解析中…</p>';

    let existing, courses;
    try {
      [existing, courses] = await Promise.all([listRecipes(), listCourses()]);
    } catch (err) {
      area.innerHTML = `<p class="error">${escapeHtml(err.message)}</p>`;
      return;
    }

    const names = new Set(existing.map(r => r.name));
    const courseByName = new Map(courses.map(c => [c.name, c.id]));   // 分類名稱 → id

    const items = parseRecipeText(container.querySelector('#paste').value)
      .map(r => prepare(r, names, courseByName));

    if (items.length === 0) {
      area.innerHTML = '<p class="muted">沒有找到任何食譜，請確認文字格式。</p>';
      return;
    }
    drawPreview(area, items);
  });
}

// 解析結果 → 加上「分類 id」、「能不能匯入」、「是不是同名」
function prepare(recipe, names, courseByName) {
  const problems = [...recipe.problems];
  const courseIds = [];
  for (const n of recipe.courseNames) {
    const id = courseByName.get(n);
    if (id) courseIds.push(id);
    else problems.push(`分類「${n}」在 app 裡不存在，略過這個分類`);
  }
  return {
    recipe,
    courseIds,
    problems,
    warnings: recipe.warnings,   // 🆕
    blocking: !recipe.name || recipe.ingredients.length === 0,   // 缺這些就不能匯入
    duplicate: names.has(recipe.name),
  };
}

function drawPreview(area, items) {
  area.innerHTML = `
    <p class="muted">
      共 ${items.length} 道，其中 ${items.filter(it => it.warnings.length).length} 道有內容要檢查。
      勾選要匯入的食譜（同名的預設不勾，請自己決定）。
    </p>
    ${items.map((it, i) => `
      <section class="card">
        <label class="import-head">
          <input type="checkbox" class="include" data-index="${i}"
            ${it.blocking || it.duplicate ? '' : 'checked'} ${it.blocking ? 'disabled' : ''}>
          <strong>${escapeHtml(it.recipe.name || '（沒有菜名）')}</strong>
          <span class="badge">${it.recipe.servings} 人份</span>
          ${it.duplicate ? '<span class="badge warn">已有同名食譜</span>' : ''}
          ${it.problems.length ? `<span class="badge warn">格式 ${it.problems.length}</span>` : ''}
          ${it.warnings.length ? `<span class="badge warn">要檢查 ${it.warnings.length}</span>` : ''}
          <span class="import-status" data-index="${i}"></span>
        </label>
        ${it.problems.length ? `<ul class="error">${it.problems.map(p => `<li>${escapeHtml(p)}</li>`).join('')}</ul>` : ''}
        ${it.warnings.length ? `<ul class="warn-list">${it.warnings.map(w => `<li>${escapeHtml(w)}</li>`).join('')}</ul>` : ''}
        <details>
          <summary class="muted">看內容（${it.recipe.ingredients.length} 樣食材、${it.recipe.steps.length} 個步驟）</summary>
          <ul class="ing-list">
            ${it.recipe.ingredients.map(g => `
            <li>
              <span>${escapeHtml(g.name)}</span>
              <span class="muted">${fmtQtyRange(g.quantity, g.quantity_max)} ${escapeHtml(g.unit)}・${g.category}</span>
            </li>`).join('')}
          </ul>
          <ol class="steps">${it.recipe.steps.map(s => `<li>${escapeHtml(s)}</li>`).join('')}</ol>
          ${it.recipe.source ? `<p class="muted">來源：${escapeHtml(it.recipe.source)}</p>` : ''}
        </details>
      </section>`).join('')}
    <div class="actions">
      <button id="import-btn" class="btn primary">匯入勾選的食譜</button>
    </div>
    <p id="import-result"></p>`;

  area.querySelector('#import-btn').addEventListener('click', async (e) => {
    e.target.disabled = true;
    const checked = [...area.querySelectorAll('.include:checked')];
    let ok = 0, failed = 0;

    for (const cb of checked) {
      const it = items[Number(cb.dataset.index)];
      const status = area.querySelector(`.import-status[data-index="${cb.dataset.index}"]`);
      status.textContent = '匯入中…';
      try {
        await saveRecipe({
          name: it.recipe.name,
          servings: it.recipe.servings,
          // 來源沒有獨立欄位，先附在做法的最後一行
          steps: it.recipe.steps.join('\n') || null,
          sourceUrl: /^https?:\/\//.test(it.recipe.source) ? it.recipe.source : null,
          courseIds: it.courseIds,
          ingredients: it.recipe.ingredients,
        });
        status.textContent = '✅ 已匯入';
        cb.checked = false;
        cb.disabled = true;     // 避免再按一次匯入時重複
        ok++;
      } catch (err) {
        status.textContent = `❌ ${err.message}`;
        failed++;
      }
    }

    e.target.disabled = false;
    area.querySelector('#import-result').innerHTML =
      `完成：成功 ${ok} 道，失敗 ${failed} 道。<a href="#/recipes">回食譜庫 →</a>`;
  });
}