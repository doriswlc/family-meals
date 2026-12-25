// js/views/plan.js
import { findConflicts, conflictText } from '../food-match.js';   // 🆕
import { listSlots, saveSlot, deleteSlot, copySlot } from '../api/plan.js';
import { listRecipes } from '../api/recipes.js';
import { listCourses } from '../api/courses.js';
import { listPeople, listOverrides } from '../api/people.js';
import { isPresent } from '../presence.js';   // 🆕
import { prepDateISO } from '../bento-prep.js';   // 🆕 16
import { MEAL_TYPES } from '../constants.js';
import { toISODate, parseISODate, addDays, startOfWeek, formatDay } from '../dates.js';
import { setTitle, escapeHtml } from '../ui.js';

const MEAL_LABEL = Object.fromEntries(MEAL_TYPES.map(m => [m.value, m.label]));   // 'bento' → '便當'
const MEAL_ORDER = Object.fromEntries(MEAL_TYPES.map((m, i) => [m.value, i]));    // 'bento' → 2

export async function render(container, params) {
  setTitle('菜單');

  // ── 算出這一週的 7 天 ──
  const base = params.week ? parseISODate(params.week) : new Date();
  if (!base) {
    container.innerHTML = `<section class="card"><p>日期格式不正確。<a href="#/plan">回到本週</a></p></section>`;
    return;
  }
  const weekStart = startOfWeek(base);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const fromISO = toISODate(days[0]);
  const toISO = toISODate(days[6]);

  container.innerHTML = `
    <div class="week-nav">
      <a class="btn" href="#/plan/${toISODate(addDays(weekStart, -7))}">‹ 上週</a>
      <a class="btn" href="#/plan">本週</a>
      <a class="btn" href="#/plan/${toISODate(addDays(weekStart, 7))}">下週 ›</a>
    </div>
    <p class="week-title">${formatDay(days[0])} – ${formatDay(days[6])}</p>
    <div id="week"><p class="muted">載入中…</p></div>
    <dialog id="slot-dialog" class="slot-dialog"></dialog>`;

  const weekEl = container.querySelector('#week');
  const dialog = container.querySelector('#slot-dialog');

  // ── 讀取資料：4 件事同時做 ──
  let slots, recipes, courses, people, overrides;
  try {
    [slots, recipes, courses, people, overrides] = await Promise.all([
      listSlots(fromISO, toISO), listRecipes(), listCourses(), listPeople(), listOverrides(fromISO, toISO),
    ]);
  } catch (err) {
    weekEl.innerHTML = `<p class="error">${escapeHtml(err.message)}</p>`;
    return;
  }

  const recipeById = new Map(recipes.map(r => [r.id, r]));   // 🆕
  const drawWeek = () => {
    weekEl.innerHTML = days
      .map(d => dayCard(d, slots.filter(s => s.slot_date === toISODate(d)), recipeById, people))
      .join('');
  };
  const reload = async () => {
    slots = await listSlots(fromISO, toISO);
    drawWeek();
  };
  drawWeek();

  // ── 點「＋ 加一餐」或點某一餐 ──
  weekEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'add')  openEditor({ slot_date: btn.dataset.date });
    if (btn.dataset.action === 'edit') openEditor(slots.find(s => s.id === btn.dataset.id));
  });

  // ── 編輯對話框 ──
  function openEditor(slot) {
    const isNew = !slot.id;
    const mealType = slot.meal_type ?? 'dinner';
    const chosen = new Set((slot.recipes ?? []).map(r => r.id));                 // ② 選了哪些菜
    const present = new Set(slot.personIds ?? defaultPeople(mealType, slot.slot_date, people, overrides));

    dialog.innerHTML = `
      <form id="slot-form" class="form slot-form" data-meal="${mealType}">
        <h2>${formatDay(parseISODate(slot.slot_date))}・${isNew ? '新增一餐' : '編輯'}</h2>

        <label>餐別
          <select name="mealType">
            ${MEAL_TYPES.map(m => `<option value="${m.value}" ${m.value === mealType ? 'selected' : ''}>${m.label}</option>`).join('')}
          </select>
        </label>

        <fieldset class="course-picker">
          <legend>誰要吃</legend>
          <div class="options">
            ${people.map(p => `
              <label class="pick">
                <input type="checkbox" name="personIds" value="${p.id}" ${present.has(p.id) ? 'checked' : ''}> ${escapeHtml(p.display_name)}
              </label>`).join('')}
          </div>
        </fieldset>

        <label class="boxes-field">便當盒數（0 = 跟人數一樣）
          <input name="boxes" type="number" min="0" step="1" value="${slot.boxes ?? 0}">
        </label>
        <div class="bento-only">
          <button type="button" class="btn small" data-action="from-dinner">🍱 帶入前一晚晚餐的菜</button>
          <p id="from-dinner-msg" class="muted"></p>
          <fieldset class="course-picker copy-days">
            <legend>同時複製到</legend>
            <div class="options">
              ${days.filter(d => toISODate(d) !== slot.slot_date).map(d => {
                const iso = toISODate(d);
                const hasBento = slots.some(s => s.slot_date === iso && s.meal_type === 'bento');
                return `
                  <label class="pick">
                    <input type="checkbox" name="copyTo" value="${iso}" ${iso < toISODate(new Date()) ? 'disabled' : ''}>
                    ${formatDay(d)}${hasBento ? '<span class="muted">（已有便當）</span>' : ''}
                  </label>`;
              }).join('')}
            </div>
          </fieldset>
        </div>

        <div>
          <div class="picker-head">選菜（已選 <span id="picked-count">${chosen.size}</span> 道）</div>
          <input id="recipe-search" type="search" placeholder="搜尋菜名或食材" autocomplete="off">
          <div id="picker-courses" class="chip-bar">
            ${[{ id: '', name: '全部' }, ...courses].map(c => `
              <button type="button" class="filter-chip ${c.id === '' ? 'active' : ''}" data-id="${c.id}">${escapeHtml(c.name)}</button>`).join('')}
          </div>
          <div id="recipe-options" class="recipe-options"></div>
        </div>
        <div id="slot-summary" class="slot-summary"></div>
        <label>備註 <input name="note" value="${escapeHtml(slot.note ?? '')}" placeholder="例：外食、吃剩菜"></label>

        <p id="slot-msg" class="error"></p>
        <div class="actions">
          <button class="btn primary">儲存</button>
          <button type="button" class="btn" data-action="close">取消</button>
          ${isNew ? '' : '<button type="button" class="btn danger" data-action="delete">刪除這一餐</button>'}
        </div>
      </form>`;

    const form = dialog.querySelector('#slot-form');
    const optionsEl = form.querySelector('#recipe-options');
    const searchEl = form.querySelector('#recipe-search');
    let courseId = '';

    // ── 菜的清單：依搜尋和分類篩選；勾選狀態一律以 chosen 為準 ──
    const drawOptions = () => {
      const q = searchEl.value.trim();
      const shown = recipes
        .filter(r =>
          (!courseId || r.recipe_courses.some(c => c.id === courseId)) &&
          (!q || r.name.includes(q) || r.recipe_ingredients.some(i => i.name.includes(q))))
        .sort((a, b) => chosen.has(b.id) - chosen.has(a.id));   // 已選的排前面
      optionsEl.innerHTML = shown.length
        ? shown.map(r => `
            <label class="recipe-option">
              <input type="checkbox" value="${r.id}" ${chosen.has(r.id) ? 'checked' : ''}> ${escapeHtml(r.name)}
            </label>`).join('')
        : '<p class="muted pad">找不到符合的菜</p>';
    };
    drawOptions();

    // 🆕 份量與提醒：讀取目前畫面上的狀態，每次有變動就重算
    const summaryEl = form.querySelector('#slot-summary');
    const drawSummary = () => {
      const type = form.mealType.value;
      const ids = new Set([...form.querySelectorAll('[name=personIds]:checked')].map(cb => cb.value));
      const attendees = people.filter(p => ids.has(p.id));
      const picked = [...chosen].map(id => recipeById.get(id)).filter(Boolean);

      if (picked.length === 0) { summaryEl.innerHTML = ''; return; }

      const needed = type === 'bento' ? (Number(form.boxes.value) || attendees.length) : attendees.length;
      const unit = type === 'bento' ? '盒' : '人';
      const conflicts = findConflicts(picked, attendees);

      summaryEl.innerHTML = `
        <h3>份量（${needed} ${unit}）</h3>
        <ul>
          ${picked.map(r => `<li>${escapeHtml(r.name)}：食譜 ${r.servings} 人份 → ${scaleText(needed, r.servings)}</li>`).join('')}
        </ul>
        ${conflicts.length
          ? `<h3>提醒</h3><ul class="conflicts">${conflicts.map(c => `<li class="${c.level}">${escapeHtml(conflictText(c))}</li>`).join('')}</ul>`
          : '<p class="muted">出席的人都沒有不吃的食材 👍</p>'}`;
    };
    drawSummary();
    form.addEventListener('change', drawSummary);   // 勾選人、勾選菜、換餐別
    form.addEventListener('input', drawSummary);    // 改盒數

    searchEl.addEventListener('input', drawOptions);

    form.querySelector('#picker-courses').addEventListener('click', (e) => {
      const chip = e.target.closest('.filter-chip');
      if (!chip) return;
      courseId = chip.dataset.id;
      form.querySelectorAll('#picker-courses .filter-chip').forEach(b => b.classList.toggle('active', b === chip));
      drawOptions();
    });

    optionsEl.addEventListener('change', (e) => {
      const id = e.target.value;
      if (e.target.checked) chosen.add(id); else chosen.delete(id);
      form.querySelector('#picked-count').textContent = chosen.size;
    });

    // ③ 換餐別：便當才顯示盒數；新增時順便換成那一餐的預設出席者
    form.mealType.addEventListener('change', () => {
      form.dataset.meal = form.mealType.value;
      if (!isNew) return;
      const ids = new Set(defaultPeople(form.mealType.value, slot.slot_date, people, overrides));
      form.querySelectorAll('[name=personIds]').forEach(cb => { cb.checked = ids.has(cb.value); });
    });

    form.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      if (btn.dataset.action === 'close') dialog.close();
      if (btn.dataset.action === 'from-dinner') await fromDinner(btn);   // 🆕 16
      if (btn.dataset.action === 'delete') {
        if (!confirm('確定要刪除這一餐嗎？')) return;
        try {
          await deleteSlot(slot.id);
          dialog.close();
          await reload();
        } catch (err) {
          form.querySelector('#slot-msg').textContent = err.message;
        }
      }
    });

    // 🆕 16：帶入前一晚晚餐的菜；只適用「準備日是前一天」的人
    async function fromDinner(btn) {
      const msgEl = form.querySelector('#from-dinner-msg');
      const prevISO = toISODate(addDays(parseISODate(slot.slot_date), -1));
      btn.disabled = true;
      try {
        // 前一天可能在上一週（週日的便當 → 週六的晚餐），畫面上只有這週的資料，所以另外查
        const prevSlots = await listSlots(prevISO, prevISO);
        const dinnerIds = new Set(prevSlots
          .filter(s => s.meal_type === 'dinner')
          .flatMap(s => s.recipes.map(r => r.id)));
        if (dinnerIds.size === 0) {
          msgEl.textContent = `${formatDay(parseISODate(prevISO))}還沒排晚餐。`;
          return;
        }
        dinnerIds.forEach(id => chosen.add(id));          // 加進去，原本選的不動

        // 準備日不是前一天的人（例如週日一次做好週二的便當）：取消勾選，請他另外排
        const others = [];
        form.querySelectorAll('[name=personIds]:checked').forEach(cb => {
          const p = people.find(x => x.id === cb.value);
          if (p && prepDateISO(slot.slot_date, p.bento_prep_weekdays) !== prevISO) {
            cb.checked = false;
            others.push(p.display_name);
          }
        });

        form.querySelector('#picked-count').textContent = chosen.size;
        drawOptions();
        drawSummary();
        msgEl.textContent = `已帶入 ${dinnerIds.size} 道菜，不適合放便當的可以取消勾選。`
          + (others.length ? `\n${others.join('、')}的便當不是前一晚做的，已取消勾選，請另外加一個便當。` : '');
      } catch (err) {
        msgEl.textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = new FormData(form);
      const type = f.get('mealType');
      const personIds = f.getAll('personIds');
      const content = {                      // 🔄 17：這一格和複製的格子共用同一份內容
        mealType: type,
        boxes: type === 'bento' ? (Number(f.get('boxes')) || personIds.length) : 0,
        note: f.get('note'),
        recipeIds: [...chosen],              // ② 從 Set 拿，不是從畫面上的勾選框
        personIds,
      };
      // 🆕 17：只有便當才複製（勾完又改成晚餐的話，勾選框被藏起來但還是勾著，所以要再判斷一次）
      const copyTo = type === 'bento' ? f.getAll('copyTo') : [];

      const btn = e.submitter;
      btn.disabled = true;
      const msgEl = form.querySelector('#slot-msg');
      try {
        const id = await saveSlot({ id: slot.id ?? null, date: slot.slot_date, ...content });
        slot.id = id;                        // 🆕 存好就記住：失敗後重按，這一格是「更新」不是再新增
        if (copyTo.length) await copySlot(id, copyTo);   // 🔄 17-2：一次呼叫，全部成功或全部沒發生
        dialog.close();
        await reload();
      } catch (err) {
        msgEl.textContent = err.message;
        btn.disabled = false;
        await reload();                      // 有些可能已經存好了，畫面要跟上
      }
    });

    dialog.showModal();   // ④ 打開對話框
  }
}

// ── 一天的卡片 ──
function dayCard(date, daySlots, recipeById, people) {
  const iso = toISODate(date);
  const isToday = iso === toISODate(new Date());
  const sorted = [...daySlots].sort((a, b) => MEAL_ORDER[a.meal_type] - MEAL_ORDER[b.meal_type]);

  return `
    <section class="card day ${isToday ? 'today' : ''}">
      <h2>${formatDay(date)}${isToday ? ' <span class="badge owner">今天</span>' : ''}</h2>
      ${sorted.map(s => `
        <button type="button" class="slot" data-action="edit" data-id="${s.id}">
          <span class="slot-meal">${MEAL_LABEL[s.meal_type]}${s.meal_type === 'bento' ? `・${s.boxes}盒` : ''}</span>
          <span class="slot-body">
            ${s.recipes.length ? `<span>${s.recipes.map(r => escapeHtml(r.name)).join('、')}</span>` : ''}
            ${s.note ? `<span class="muted">${escapeHtml(s.note)}</span>` : ''}
          </span>
          <span class="muted slot-people">${s.personIds.length}人</span>
          ${slotAlerts(s, recipeById, people)}
        </button>`).join('')}
      <button type="button" class="btn add-slot" data-action="add" data-date="${iso}">＋ 加一餐</button>
    </section>`;
}

// 預設誰要吃：規則在 presence.js（便當只算要帶便當的人 → 指定日期登記 → 每週規則）
function defaultPeople(mealType, dateISO, people, overrides) {
  return people.filter(p => isPresent(p, dateISO, mealType, overrides)).map(p => p.id);
}

// 這一餐的喜惡提醒（只看出席者）
function slotAlerts(slot, recipeById, people) {
  const attendees = people.filter(p => slot.personIds.includes(p.id));
  const recipes = slot.recipes.map(r => recipeById.get(r.id)).filter(Boolean);
  const conflicts = findConflicts(recipes, attendees);
  if (conflicts.length === 0) return '';
  return `<span class="slot-alerts">
    ${conflicts.map(c => `<span class="${c.level}">${escapeHtml(conflictText(c))}</span>`).join('')}
  </span>`;
}

// 需要的份量 ÷ 食譜的基準份量 → 要做幾倍
function scaleText(needed, servings) {
  if (needed === 0) return '還沒選人';
  const ratio = needed / servings;
  return ratio === 1 ? '照食譜做' : `做 ×${Math.round(ratio * 10) / 10}`;
}