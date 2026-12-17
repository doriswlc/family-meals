// js/views/recipe-form.js
import { setUnsavedCheck } from '../unsaved.js';   // 🆕
import { getRecipe, saveRecipe } from '../api/recipes.js';
import { setTitle, escapeHtml } from '../ui.js';
import { INGREDIENT_CATEGORIES } from '../constants.js';
import { listCourses } from '../api/courses.js';   // 🆕
import { state } from '../auth.js';                // 🆕 判斷是不是家長

export async function render(container, params) {
  const isEdit = Boolean(params.id);
  setTitle(isEdit ? '編輯食譜' : '新增食譜');

  let recipe = { id: null, name: '', servings: 4, steps: '', source_url: null, recipe_courses: [], recipe_ingredients: [] };
  let courses;
  try {
    // 🔄 分類清單和食譜同時讀取
    [courses, recipe] = await Promise.all([
      listCourses(),
      isEdit ? getRecipe(params.id) : recipe,
    ]);
  } catch (err) {
    container.innerHTML = `<section class="card"><p class="error">${escapeHtml(err.message)}</p></section>`;
    return;
  }
  if (!recipe) {
    container.innerHTML = `<section class="card"><p>找不到這份食譜。<a href="#/recipes">回食譜列表</a></p></section>`;
    return;
  }

  const ings = recipe.recipe_ingredients.length ? recipe.recipe_ingredients : [{}, {}, {}];   // 新食譜先給 3 列空白

  container.innerHTML = `
    <form id="recipe-form">
      <p id="msg" class="error"></p>
      ${recipe.is_public ? `<p class="warn-list">
        這是公版食譜：修改會影響所有加入的家庭，並留下修改紀錄（誰、什麼時候、改了什麼）。
        調整份量、調味可以直接改；如果要換食材，建議回上一頁按「另存成我家的版本」。
      </p>` : ''}

      <section class="card form">
        <label>菜名 <input name="name" required value="${escapeHtml(recipe.name)}" placeholder="例：番茄炒蛋"></label>
        <label>基準份量（幾人份）<input name="servings" type="number" min="1" step="1" required value="${recipe.servings}"></label>
        <fieldset class="course-picker">
          <legend>分類（可複選）${state.role === 'owner' ? '　<a href="#/courses">管理分類</a>' : ''}</legend>
          <div class="options">
            ${courses.map(c => `
              <label class="pick">
                <input type="checkbox" name="courseIds" value="${c.id}"
                  ${recipe.recipe_courses.some(rc => rc.id === c.id) ? 'checked' : ''}> ${escapeHtml(c.name)}
              </label>`).join('')}
          </div>
        </fieldset>
      </section>

      <section class="card">
        <h2>食材</h2>
        <div id="ing-list">${ings.map(ingRow).join('')}</div>
        <button type="button" class="btn" data-action="add-ing">＋ 加一列食材</button>
      </section>

      <section class="card form">
        <label>做法（一行一個步驟）<textarea name="steps" rows="8">${escapeHtml(recipe.steps ?? '')}</textarea></label>
        <label>參考來源網址
          <input name="sourceUrl" type="url" pattern="https?://.+" placeholder="https://…"
            value="${escapeHtml(recipe.source_url ?? '')}">
        </label>
      </section>

      <div class="actions">
        <button class="btn primary">儲存</button>
        <a class="btn" href="${isEdit ? `#/recipes/${recipe.id}` : '#/recipes'}">取消</a>
      </div>
    </form>`;

  const form = container.querySelector('#recipe-form');
  const list = form.querySelector('#ing-list');
  // 🔄 快照比對：現在的內容跟剛打開時不一樣，才算「改過」
  const snapshot = () => JSON.stringify(readForm(form));
  const original = snapshot();
  let saved = false;
  setUnsavedCheck(() => !saved && snapshot() !== original);

  // ② 監聽器掛在 form 上（不是 container），離開頁面時會跟著 form 一起消失
  form.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;

    if (btn.dataset.action === 'add-ing') {
      list.insertAdjacentHTML('beforeend', ingRow({}));        // ③ 在清單最後面加一列
      list.lastElementChild.querySelector('input').focus();
    } else if (btn.dataset.action === 'remove-ing') {
      btn.closest('.ing-row').remove();
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.submitter;
    btn.disabled = true;

    try {
      const data = readForm(form);
      const bad = data.ingredients.find(i =>
        i.quantity_max != null && !(i.quantity != null && i.quantity_max > i.quantity));
      if (bad) throw new Error(`「${bad.name}」的區間要填「最少～最多」，而且最多要比最少大`);

      const id = await saveRecipe({ id: recipe.id, ...data });
      saved = true;                                                        // 🔄 取代 dirty = false
      location.hash = `#/recipes/${id}`;
    } catch (err) {
      form.querySelector('#msg').textContent = err.message;
      window.scrollTo({ top: 0, behavior: 'smooth' });
      btn.disabled = false;
    }
  });
}

function ingRow(ing) {
  return `
    <div class="ing-row">
      <input name="ingName" placeholder="食材" value="${escapeHtml(ing.name ?? '')}">
      <input name="ingQty" type="number" step="any" min="0" inputmode="decimal" placeholder="數量" value="${ing.quantity ?? ''}">
      <input name="ingMax" type="number" step="any" min="0" inputmode="decimal" placeholder="～最多" value="${ing.quantity_max ?? ''}">
      <input name="ingUnit" placeholder="單位" value="${escapeHtml(ing.unit ?? '')}">
      <select name="ingCat">
        ${INGREDIENT_CATEGORIES.map(c => `<option ${c === (ing.category ?? '其他') ? 'selected' : ''}>${c}</option>`).join('')}
      </select>
      <button type="button" class="chip-x" data-action="remove-ing" aria-label="刪除這列">×</button>
    </div>`;
}

// 🆕 讀取整個表單 → 要存的資料（存檔、快照都用這個）
function readForm(form) {
  const f = new FormData(form);
  return {
    name: f.get('name').trim(),
    servings: Number(f.get('servings')),
    steps: f.get('steps').trim() || null,
    sourceUrl: f.get('sourceUrl').trim() || null,
    courseIds: f.getAll('courseIds'),
    ingredients: collectIngredients(f),
  };
}

// ④ 同名的欄位有很多個，用 getAll 一次全部拿出來，再依位置配對
function collectIngredients(f) {
  const names = f.getAll('ingName');
  const qtys  = f.getAll('ingQty');
  const maxes = f.getAll('ingMax');   // 🆕
  const units = f.getAll('ingUnit');
  const cats  = f.getAll('ingCat');

  return names
    .map((name, i) => ({
      name: name.trim(),
      quantity: qtys[i] === '' ? null : Number(qtys[i]),
      quantity_max: maxes[i] === '' ? null : Number(maxes[i]),   // 🆕 key 名稱要跟 SQL 的 e->>'quantity_max' 一樣
      unit: units[i].trim(),
      category: cats[i],
    }))
    .filter(ing => ing.name !== '');   // 沒填名稱的空白列略過
}
