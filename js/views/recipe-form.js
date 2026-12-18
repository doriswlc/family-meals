// js/views/recipe-form.js
import { setUnsavedCheck } from '../unsaved.js';
import { getRecipe, saveRecipe, listRecipes } from '../api/recipes.js';
import { ingredientSuggestions } from '../ingredient-names.js';
import { guessCategory } from '../ingredient-category.js';
import { setTitle, escapeHtml } from '../ui.js';
import { INGREDIENT_CATEGORIES, STAGE_NAMES } from '../constants.js';
import { listCourses } from '../api/courses.js';
import { state } from '../auth.js';
import { buildStages, joinStages } from '../ingredient-groups.js';

export async function render(container, params) {
  const isEdit = Boolean(params.id);
  setTitle(isEdit ? '編輯食譜' : '新增食譜');

  let recipe = { id: null, name: '', servings: 4, steps: '', source_url: null, recipe_courses: [], recipe_ingredients: [] };
  let courses, allRecipes;
  try {
    [courses, recipe, allRecipes] = await Promise.all([
      listCourses(),
      isEdit ? getRecipe(params.id) : recipe,
      listRecipes(),                              // 🆕 用過的食材名稱從這裡來
    ]);
  } catch (err) {
    container.innerHTML = `<section class="card"><p class="error">${escapeHtml(err.message)}</p></section>`;
    return;
  }
  if (!recipe) {
    container.innerHTML = `<section class="card"><p>找不到這份食譜。<a href="#/recipes">回食譜列表</a></p></section>`;
    return;
  }

  const suggestions = ingredientSuggestions(allRecipes);
  const known = new Map(suggestions.map(s => [s.name, s]));   // 名稱 → { category, unit }，選了名稱時查
  // 🔄 食材＋做法 → 一個階段一區。第一區一定是「不分階段」（家常菜就只有這一區）
  const stages = buildStages(recipe.recipe_ingredients, recipe.steps);
  if (stages[0]?.title !== null) stages.unshift({ title: null, ingredients: [], steps: [] });
  if (!isEdit) stages[0].ingredients = [{}, {}, {}];   // 新食譜先給 3 列空白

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

      <!-- 🆕 一個階段一區 -->
      <div id="stages">${stages.map(stageHtml).join('')}</div>
      <datalist id="stage-names">${STAGE_NAMES.map(n => `<option value="${n}">`).join('')}</datalist>
      <datalist id="ing-names">${suggestions.map(s => `<option value="${escapeHtml(s.name)}">`).join('')}</datalist>
      <dialog id="sub-dialog" class="card"></dialog>
      <p class="muted">需要等一段時間（發酵、醃漬），或可以分開準備（醃料、醬汁）時，就加一個階段。</p>
      <button type="button" class="btn" data-action="add-stage">＋ 加一個階段</button>

      <section class="card form">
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
  const stagesEl = form.querySelector('#stages');
  // 快照比對：現在的內容跟剛打開時不一樣，才算「改過」
  const snapshot = () => JSON.stringify(readForm(form));
  const original = snapshot();
  let saved = false;
  setUnsavedCheck(() => !saved && snapshot() !== original);

  form.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const section = btn.closest('[data-stage]');   // 按鈕所在的那一區（「加一個階段」沒有）

    switch (btn.dataset.action) {
      case 'add-ing': {
        const list = section.querySelector('.ing-list');
        list.insertAdjacentHTML('beforeend', ingRow({}));
        list.lastElementChild.querySelector('input').focus();
        break;
      }
      case 'remove-ing':
        btn.closest('.ing-row').remove();
        break;
      case 'add-stage':
        stagesEl.insertAdjacentHTML('beforeend', stageHtml({ title: '', ingredients: [{}], steps: [] }));
        stagesEl.lastElementChild.querySelector('[name="stageTitle"]').focus();
        break;
      case 'remove-stage':
        if (confirm('確定要刪除這個階段嗎？裡面的食材和步驟會一起刪除。')) section.remove();
        break;
      case 'add-product':
        addProductRow(section);
        break;
      case 'add-sub':
        addSubRow(section);
        break;
    }
  });

  // 🆕 選好（或打完）食材名稱：分類還是預設的「其他」就自動帶入；單位空白就帶入常用單位
  form.addEventListener('change', (e) => {
    if (e.target.name !== 'ingName') return;
    const name = e.target.value.trim();
    if (!name) return;

    const row = e.target.closest('.ing-row');
    const cat = row.querySelector('[name="ingCat"]');
    const unit = row.querySelector('[name="ingUnit"]');
    const hit = known.get(name);

    if (cat.value === '其他') cat.value = hit?.category ?? guessCategory(name);   // 沒用過的名稱就用猜的
    if (!unit.value.trim() && hit?.unit) unit.value = hit.unit;
  });

  // 🆕 選一道自製食材，加在這一區的最後面（名稱跟著那道食譜、分類免採買，數量自己填）
  async function addSubRow(section) {
    const sub = await pickSubRecipe(form.querySelector('#sub-dialog'), allRecipes, recipe.id);
    if (!sub) return;
    const list = section.querySelector('.ing-list');
    list.insertAdjacentHTML('beforeend', ingRow({ name: sub.name, sub_recipe_id: sub.id, category: '免採買' }));
    list.lastElementChild.querySelector('[name="ingQty"]').focus();
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.submitter;
    btn.disabled = true;

    try {
      const data = readForm(form);
      const bad = data.ingredients.find(i =>
        i.quantity_max != null && !(i.quantity != null && i.quantity_max > i.quantity));
      if (bad) throw new Error(`「${bad.name}」的區間要填「最少～最多」，而且最多要比最少大`);

      // 🆕 同一個階段名只能出現一次，不然存回去會被合併成同一個階段
      const titles = [...form.querySelectorAll('[name="stageTitle"]')].map(i => i.value.trim());
      const dup = titles.find((t, i) => titles.indexOf(t) !== i);
      if (dup) throw new Error(`階段「${dup}」重複了，同一個名稱只能有一個階段`);

      const id = await saveRecipe({ id: recipe.id, ...data });
      saved = true;
      location.hash = `#/recipes/${id}`;
    } catch (err) {
      form.querySelector('#msg').textContent = err.message;
      window.scrollTo({ top: 0, behavior: 'smooth' });
      btn.disabled = false;
    }
  });
}

// 🆕 一區：第一區（title 是 null）沒有階段名，其他區有
function stageHtml(s) {
  const titled = s.title !== null;
  return `
    <section class="card stage-edit" data-stage>
      ${titled ? `
        <div class="stage-head">
          <input name="stageTitle" list="stage-names" required
            placeholder="階段名稱，例：中種、醃料" value="${escapeHtml(s.title)}">
          <button type="button" class="chip-x" data-action="remove-stage" aria-label="刪除這個階段">×</button>
        </div>` : ''}
      <h3>食材</h3>
      <div class="ing-list">${s.ingredients.map(ingRow).join('')}</div>
      <div class="row-actions">
        <button type="button" class="btn small" data-action="add-ing">＋ 加一列食材</button>
        <button type="button" class="btn small" data-action="add-sub">＋ 使用自製食材</button>
        ${titled ? '<button type="button" class="btn small" data-action="add-product">＋ 使用前面階段的成品</button>' : ''}
      </div>
      <label>做法（一行一個步驟）
        <textarea name="stageSteps" rows="${titled ? 4 : 8}">${escapeHtml(s.steps.join('\n'))}</textarea>
      </label>
    </section>`;
}

function ingRow(ing) {
  const sub = ing.sub_recipe_id ?? '';   // 🆕 有值＝自製食材
  return `
    <div class="ing-row${sub ? ' sub-row' : ''}">
      <input name="ingName" ${sub ? 'readonly title="自製食材：名稱跟著那道食譜"' : 'list="ing-names"'}
        placeholder="食材" value="${escapeHtml(ing.name ?? '')}">
      <input type="hidden" name="ingSub" value="${sub}">
      <input name="ingQty" type="number" step="any" min="0" inputmode="decimal" placeholder="數量" value="${ing.quantity ?? ''}">
      <input name="ingMax" type="number" step="any" min="0" inputmode="decimal" placeholder="～最多" value="${ing.quantity_max ?? ''}">
      <input name="ingUnit" placeholder="單位" value="${escapeHtml(ing.unit ?? '')}">
      <select name="ingCat">
        ${INGREDIENT_CATEGORIES.map(c => `<option ${c === (ing.category ?? '其他') ? 'selected' : ''}>${c}</option>`).join('')}
      </select>
      <button type="button" class="chip-x" data-action="remove-ing" aria-label="刪除這列">×</button>
    </div>`;
}

// 🆕 加一列「前面階段的成品」：名稱＝階段名、單位「全部」、分類「免採買」（採買清單會略過）
function addProductRow(section) {
  const earlier = [];
  for (const s of section.parentElement.children) {
    if (s === section) break;                                  // 只看「這一區之前」的
    const t = s.querySelector('[name="stageTitle"]')?.value.trim();
    if (t) earlier.push(t);
  }
  if (earlier.length === 0) {
    alert('前面還沒有其他階段（要先有階段名稱）');
    return;
  }

  let name = earlier.at(-1);                                   // 只有一個：直接用
  if (earlier.length > 1) {
    const answer = prompt(`要用哪一個階段的成品？請輸入編號：\n${earlier.map((t, i) => `${i + 1}. ${t}`).join('\n')}`, String(earlier.length));
    if (answer === null) return;
    name = earlier[Number(answer) - 1];
    if (!name) {
      alert('沒有這個編號');
      return;
    }
  }

  const list = section.querySelector('.ing-list');
  list.insertAdjacentHTML('afterbegin', ingRow({ name, unit: '全部', category: '免採買' }));   // 成品放在最前面
}

// 讀取整個表單 → 要存的資料（存檔、快照都用這個）
function readForm(form) {
  const f = new FormData(form);
  const { ingredients, steps } = joinStages(readStages(form.querySelector('#stages')));
  return {
    name: f.get('name').trim(),
    servings: Number(f.get('servings')),
    steps,
    sourceUrl: f.get('sourceUrl').trim() || null,
    courseIds: f.getAll('courseIds'),
    ingredients,
  };
}

// 🆕 畫面上的每一區 → [{ title, ingredients, steps }]（再交給 joinStages）
function readStages(stagesEl) {
  return [...stagesEl.querySelectorAll('[data-stage]')].map(sec => {
    const val = (row, name) => row.querySelector(`[name="${name}"]`).value;
    return {
      title: sec.querySelector('[name="stageTitle"]')?.value.trim() || null,
      ingredients: [...sec.querySelectorAll('.ing-row')]
        .map(row => ({
          name: val(row, 'ingName').trim(),
          quantity: val(row, 'ingQty') === '' ? null : Number(val(row, 'ingQty')),
          quantity_max: val(row, 'ingMax') === '' ? null : Number(val(row, 'ingMax')),
          unit: val(row, 'ingUnit').trim(),
          category: val(row, 'ingCat'),
          sub_recipe_id: val(row, 'ingSub') || null,   // 🆕
        }))
        .filter(ing => ing.name !== ''),                       // 沒填名稱的空白列略過
      steps: sec.querySelector('[name="stageSteps"]').value
        .split('\n').map(s => s.trim()).filter(Boolean),
    };
  });
}
// 🆕 挑一道自製食材：回傳選到的食譜，取消就回傳 null
// 預設只列「自製食材」分類（有的話），可以切換成全部；不能選自己
function pickSubRecipe(dlg, allRecipes, selfId) {
  const candidates = allRecipes.filter(r => r.id !== selfId);
  const isHomemade = (r) => r.recipe_courses.some(c => c.name === '自製食材');

  dlg.innerHTML = `
    <h2>使用自製食材</h2>
    <input type="search" placeholder="搜尋菜名">
    <label class="pick">
      <input type="checkbox" ${candidates.some(isHomemade) ? 'checked' : ''}> 只列出「自製食材」分類
    </label>
    <ul class="sub-list"></ul>
    <div class="actions"><button type="button" class="btn" data-close>取消</button></div>`;

  const draw = () => {
    const word = dlg.querySelector('input[type="search"]').value.trim();
    const onlyHomemade = dlg.querySelector('input[type="checkbox"]').checked;
    const shown = candidates.filter(r => (!onlyHomemade || isHomemade(r)) && (!word || r.name.includes(word)));
    dlg.querySelector('.sub-list').innerHTML = shown.length
      ? shown.map(r => `<li><button type="button" class="btn small" data-pick="${r.id}">${escapeHtml(r.name)}</button></li>`).join('')
      : '<li class="muted">沒有符合的食譜</li>';
  };

  return new Promise((resolve) => {
    dlg.oninput = draw;                               // 打字、勾選都重畫清單
    dlg.onclick = (e) => {
      const pick = e.target.closest('[data-pick]');
      if (pick) {
        dlg.close();
        resolve(candidates.find(r => r.id === pick.dataset.pick));
      } else if (e.target.closest('[data-close]')) {
        dlg.close();
        resolve(null);
      }
    };
    dlg.oncancel = () => resolve(null);               // 按 Esc 關掉
    draw();
    dlg.showModal();
  });
}