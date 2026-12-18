// js/views/recipe-detail.js
import { getRecipe, deleteRecipe, saveRecipe, listRevisions,
         setRecipePublic, addToLibrary, removeFromLibrary, setRecipeCourses } from '../api/recipes.js';
import { buildStages } from '../ingredient-groups.js';
import { listCourses } from '../api/courses.js';
import { setTitle, escapeHtml, fmtQtyRange, refreshApp } from '../ui.js';
import { diffSnapshots } from '../recipe-diff.js';
import { listNotes, addNote, updateNote, deleteNote } from '../api/notes.js';
import { state } from '../auth.js';
import { wakeLockSupported, startCooking, stopCooking, cookingRecipe } from '../wake-lock.js';

export async function render(container, params) {
  setTitle('食譜');

  let r, revisions, notes;
  try {
    // 🔄 食譜、修改紀錄、心得同時讀
    [r, revisions, notes] = await Promise.all([getRecipe(params.id), listRevisions(params.id), listNotes(params.id)]);
  } catch (err) {
    container.innerHTML = `<section class="card"><p class="error">${escapeHtml(err.message)}</p></section>`;
    return;
  }
  if (!r) {
    container.innerHTML = `<section class="card"><p>找不到這份食譜。<a href="#/recipes">回食譜列表</a></p></section>`;
    return;
  }

  r.revisions = revisions;               // 還原時要用
    r.notes = notes;                       // 編輯心得時要用
  const canEdit = r.mine || r.inLibrary; // 自家的，或加入食譜庫的公版
  setTitle(r.name);

  // 🔄 整頁包在 .recipe-page 裡：監聽器掛在它上面，換頁時跟著一起消失
  container.innerHTML = `
    <div class="recipe-page ${isCookingThis(r) ? 'cooking' : ''}">
      <section class="card">
        <h2>${escapeHtml(r.name)}</h2>
        <p class="muted">${r.servings} 人份 ${statusBadges(r)}</p>
        ${r.recipe_courses.length ? `<p class="tag-line">${r.recipe_courses.map(c => `<span class="chip">${escapeHtml(c.name)}</span>`).join('')}</p>` : ''}
        ${wakeLockSupported ? cookButton(r) : ''}
      </section>

      ${bodyHtml(r)}
      ${isSafeUrl(r.source_url)
        ? `<p><a href="${escapeHtml(r.source_url)}" target="_blank" rel="noopener noreferrer">查看原始食譜 ↗</a></p>`
        : ''}
      ${notesHtml(r, canEdit)}
      ${r.mine && r.is_public ? '<p class="muted">公開的食譜不能刪除。還沒有別家加入時，可以先取消公開再刪除。</p>' : ''}
      <div class="actions">${actionButtons(r, state.role === 'owner')}</div>

      ${historyHtml(r, canEdit)}
      <dialog id="course-dialog"></dialog>
    </div>`;

  container.querySelector('.recipe-page').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    btn.disabled = true;
    try {
      await ACTIONS[btn.dataset.action](r, container, btn);   // 🔄 多傳 btn（還原要知道是哪一版）
    } catch (err) {
      alert(err.message);
    } finally {
      btn.disabled = false;
    }
  });
}

// 有分階段：每個階段一張卡片（材料＋步驟）；沒有：維持原本「食材」「做法」兩張卡片
function bodyHtml(r) {
  const stages = buildStages(r.recipe_ingredients, r.steps);
  const staged = stages.some(s => s.title !== null);

  if (!staged) {
    const s = stages[0] ?? { ingredients: [], steps: [] };
    return `
      <section class="card"><h2>食材</h2>${ingListHtml(s.ingredients) || '<p class="muted">還沒有食材</p>'}</section>
      <section class="card"><h2>做法</h2>${stepListHtml(s.steps) || '<p class="muted">還沒有做法</p>'}</section>`;
  }

  let n = 0;
  const earlier = new Map();   // 🆕 前面的階段：名稱 → 第幾（國字）
  return stages.map(s => {
    const html = `
      <section class="card stage">
        <h2>${s.title === null ? '準備' : `${zhNum(++n)}、${escapeHtml(s.title)}`}</h2>
        ${ingListHtml(s.ingredients, earlier)}
        ${s.ingredients.length && s.steps.length ? '<hr class="stage-sep">' : ''}
        ${stepListHtml(s.steps)}
      </section>`;
    if (s.title !== null) earlier.set(s.title, zhNum(n));   // 畫完這一張，才把自己加進「前面的階段」
    return html;
  }).join('');
}

// 🆕 earlier：前面有哪些階段。「免採買」而且名稱是前面的階段 → 是成品
function ingListHtml(ings, earlier = new Map()) {
  if (!ings.length) return '';
  return `<ul class="ing-list">${ings.map(i => {
    const qty = `${fmtQtyRange(i.quantity, i.quantity_max)} ${escapeHtml(i.unit ?? '')}`;
    if (i.sub_recipe_id) {                           // 🆕 先判斷（認 id，不認名稱）
      return `
        <li class="product">
          <span><a href="#/recipes/${i.sub_recipe_id}">${escapeHtml(i.name)}</a><span class="muted">（自製食材）</span></span>
          <span class="muted">${qty}</span>
        </li>`;
    }
    if (i.category === '免採買' && earlier.has(i.name)) {
      return `
        <li class="product">
          <span>↳ ${escapeHtml(i.name)}<span class="muted">（第${earlier.get(i.name)}階段的成品）</span></span>
          <span class="muted">${qty}</span>
        </li>`;
    }
    return `
      <li>
        <span>${escapeHtml(i.name)}</span>
        <span class="muted">${qty}</span>
      </li>`;
  }).join('')}</ul>`;
}

// 每個階段各自一個 <ol>，編號自然從 1 開始
function stepListHtml(steps) {
  if (!steps.length) return '';
  return `<ol class="steps">${steps.map(s => `<li>${escapeHtml(s)}</li>`).join('')}</ol>`;
}

const ZH_NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
const zhNum = (n) => ZH_NUM[n - 1] ?? String(n);   // 超過十個階段就用阿拉伯數字
// 🆕 煮菜模式
const isCookingThis = (r) => cookingRecipe()?.id === r.id;

function cookButton(r) {
  return isCookingThis(r)
    ? '<button type="button" class="btn primary" data-action="cook">🍳 煮菜中，螢幕不會關（按一下結束）</button>'
    : '<button type="button" class="btn" data-action="cook">🍳 煮菜模式</button>';
}
// 名稱旁的狀態標示
function statusBadges(r) {
  if (r.mine) return r.is_public ? '<span class="badge">已公開</span>' : '';
  return `<span class="badge">公版</span>${r.inLibrary ? '' : ' <span class="badge warn">還沒加入我的食譜庫</span>'}`;
}

// 依「自家的／加入的公版／還沒加入的公版」顯示不同按鈕
function actionButtons(r, isOwner) {
  const back = '<a class="btn" href="#/recipes">回列表</a>';
  const fork = `<button class="btn" data-action="fork">${r.mine ? '複製一份' : '另存成我家的版本'}</button>`;   // 🆕

  if (r.mine) return `
    <a class="btn primary" href="#/recipes/${r.id}/edit">編輯</a>
    ${fork}
    ${isOwner ? `<button class="btn" data-action="${r.is_public ? 'unpublish' : 'publish'}">${r.is_public ? '取消公開' : '公開成公版'}</button>` : ''}
    ${r.is_public ? '' : '<button class="btn danger" data-action="delete">刪除</button>'}
    ${back}`;

  if (r.inLibrary) return `
    <a class="btn primary" href="#/recipes/${r.id}/edit">編輯</a>
    ${fork}
    <button class="btn" data-action="courses">設定分類</button>
    <button class="btn danger" data-action="remove">從我的食譜庫移除</button>
    ${back}`;

  return `
    <button class="btn primary" data-action="add">加入我的食譜庫</button>
    ${fork}
    <a class="btn" href="#/recipes/public">回公版食譜</a>`;
}

// 🆕 修改紀錄（陣列是新 → 舊，所以「上一版」是下一筆）
function historyHtml(r, canEdit) {
  const revs = r.revisions;
  if (revs.length === 0) return '';
  return `
    <section class="card">
      <h2>修改紀錄</h2>
      <ol class="history">
        ${revs.map((rev, i) => {
          const older = revs[i + 1];
          const who = rev.editor_name ? `${escapeHtml(rev.editor_name)}（${escapeHtml(rev.household_name ?? '')}）` : '';
          const title = rev.note ?? (rev.editor_name ? '' : '開始記錄前的版本');
          const changes = older ? diffSnapshots(older.snapshot, rev.snapshot) : [];
          return `
            <li>
              <div class="muted">${fmtDateTime(rev.revised_at)} ${who}</div>
              ${title ? `<div>${escapeHtml(title)}</div>` : ''}
              ${changes.length ? `<ul>${changes.map(c => `<li>${escapeHtml(c)}</li>`).join('')}</ul>` : ''}
              ${i > 0 && canEdit
                ? `<button type="button" class="btn small" data-action="restore" data-rev="${rev.id}">還原成這一版</button>`
                : ''}
            </li>`;
        }).join('')}
      </ol>
    </section>`;
}

// 🆕 試作心得
function notesHtml(r, canEdit) {
  const isMine = (n) => n.user_id === state.user.id;
  return `
    <section class="card">
      <h2>試作心得${r.is_public ? ' <span class="muted">（所有家庭都看得到）</span>' : ''}</h2>
      ${r.notes.length
        ? `<ul class="notes">${r.notes.map(n => `
            <li data-note="${n.id}">
              <div class="muted">
                ${escapeHtml(n.author_name ?? '')}（${escapeHtml(n.household_name ?? '')}）・${fmtDateTime(n.created_at)}${n.updated_at ? '・已編輯' : ''}
              </div>
              <p class="note-body">${escapeHtml(n.body)}</p>
              ${isMine(n) ? `
                <button type="button" class="btn small" data-action="edit-note">編輯</button>
                <button type="button" class="btn small danger" data-action="delete-note">刪除</button>` : ''}
            </li>`).join('')}</ul>`
        : '<p class="muted">還沒有人寫心得。</p>'}
      ${canEdit ? `
        <div class="form">
          <textarea id="note-body" rows="3" maxlength="1000" placeholder="做過之後的心得或調整，例如：糖放 8 克剛好"></textarea>
          <button type="button" class="btn" data-action="add-note">送出心得</button>
        </div>` : ''}
    </section>`;
}

// 每個按鈕要做的事
const ACTIONS = {
  // 🔄 煮菜模式：開／關切換（狀態存在 wake-lock.js，換頁也不會中斷）
  async cook(r, container, btn) {
    if (isCookingThis(r)) stopCooking();
    else await startCooking(r);
    btn.outerHTML = cookButton(r);
    container.querySelector('.recipe-page').classList.toggle('cooking', isCookingThis(r));
  },
  async delete(r) {
    if (!confirm(`確定要刪除「${r.name}」嗎？\n菜單裡用到這道菜的地方也會一起移除。`)) return;
    await deleteRecipe(r.id);
    location.hash = '#/recipes';
  },
  async publish(r) {
    const subs = r.recipe_ingredients.filter(i => i.sub_recipe_id).map(i => `「${i.name}」`);
    const subNote = subs.length ? `\n這道菜用到的自製食材 ${subs.join('、')}，還沒公開的會一起公開。\n` : '';
    if (!confirm(`公開之後，所有家庭都看得到這道食譜，也可以加入他們的食譜庫並修改（會留下紀錄）。\n有家庭加入之後，就不能取消公開，也不能刪除。\n${subNote}\n確定要公開嗎？`)) return;
    await setRecipePublic(r.id, true);
    refreshApp();
  },
  async unpublish(r) {
    await setRecipePublic(r.id, false);
    refreshApp();
  },
  async add(r) {
    await addToLibrary(r.id);
    refreshApp();
  },
  async remove(r) {
    if (!confirm(`確定要把「${r.name}」從你的食譜庫移除嗎？\n（以前菜單裡的紀錄會保留）`)) return;
    await removeFromLibrary(r.id);
    location.hash = '#/recipes';
  },
  async courses(r, container) {
    await editCourses(r, container);
  },
  // 🆕 還原＝把那一版的快照再存一次（也會留下一筆紀錄）
  async restore(r, container, btn) {
    const rev = r.revisions.find(x => String(x.id) === btn.dataset.rev);
    const when = fmtDateTime(rev.revised_at);
    const warn = r.is_public ? '這是公版，所有加入的家庭都會一起變更。\n' : '';
    if (!confirm(`確定要把「${r.name}」還原成 ${when} 的版本嗎？\n${warn}還原也會留下一筆紀錄。`)) return;

    const s = rev.snapshot;
    await saveRecipe({
      id: r.id,
      name: s.name,
      servings: s.servings,
      steps: s.steps,
      sourceUrl: s.source_url,
      courseIds: r.recipe_courses.map(c => c.id),   // 分類是各家的，不在快照裡，沿用現在的
      ingredients: s.ingredients,                   // 快照的欄位名稱跟 save_recipe 收的一樣
      note: `還原成 ${when} 的版本`,
    });
    refreshApp();
  },
  // 🆕 另存：用目前的內容新增一道自家的食譜，存好直接進編輯頁
  async fork(r) {
    const name = prompt('新食譜的名稱：', r.mine ? `${r.name}（複製）` : `${r.name}（我家版）`);
    if (name === null) return;                     // 按了「取消」
    if (!name.trim()) throw new Error('請填菜名');

    const id = await saveRecipe({
      id: null,                                    // null＝新增
      name: name.trim(),
      servings: r.servings,
      steps: r.steps,
      sourceUrl: r.source_url,
      courseIds: r.recipe_courses.map(c => c.id),  // 我家的分類（還沒加入的公版是空的）
      ingredients: r.recipe_ingredients.map(({ name, quantity, quantity_max, unit, category, group_name, sub_recipe_id }) =>
        ({ name, quantity, quantity_max, unit, category, group_name, sub_recipe_id })),
    });
    location.hash = `#/recipes/${id}/edit`;        // 直接進編輯頁，改成自己要的樣子
  },
  // 🆕 試作心得
  async 'add-note'(r, container) {
    const body = container.querySelector('#note-body').value.trim();
    if (!body) return;
    await addNote(r.id, body);
    refreshApp();
  },
  async 'edit-note'(r, container, btn) {
    const li = btn.closest('li');
    const note = r.notes.find(n => String(n.id) === li.dataset.note);
    li.innerHTML = `
      <textarea rows="3" maxlength="1000">${escapeHtml(note.body)}</textarea>
      <button type="button" class="btn small primary" data-action="save-note">儲存</button>
      <button type="button" class="btn small" data-action="cancel-note">取消</button>`;
    li.querySelector('textarea').focus();
  },
  async 'save-note'(r, container, btn) {
    const li = btn.closest('li');
    const body = li.querySelector('textarea').value.trim();
    if (!body) return;
    await updateNote(li.dataset.note, body);
    refreshApp();
  },
  async 'cancel-note'() {
    refreshApp();
  },
  async 'delete-note'(r, container, btn) {
    if (!confirm('確定要刪除這則心得嗎？')) return;
    await deleteNote(btn.closest('li').dataset.note);
    refreshApp();
  },
};

// 公版在「我家」的分類：每一家各自設定
async function editCourses(r, container) {
  const courses = await listCourses();
  const dlg = container.querySelector('#course-dialog');
  dlg.innerHTML = `
    <form method="dialog" class="form">
      <h2>在我家的分類</h2>
      <fieldset class="course-picker">
        <div class="options">
          ${courses.map(c => `
            <label class="pick">
              <input type="checkbox" name="courseIds" value="${c.id}"
                ${r.recipe_courses.some(rc => rc.id === c.id) ? 'checked' : ''}> ${escapeHtml(c.name)}
            </label>`).join('')}
        </div>
      </fieldset>
      <div class="actions">
        <button class="btn primary" value="save">儲存</button>
        <button class="btn" value="cancel">取消</button>
      </div>
    </form>`;

  dlg.addEventListener('close', async () => {
    if (dlg.returnValue !== 'save') return;
    const ids = new FormData(dlg.querySelector('form')).getAll('courseIds');
    try {
      await setRecipeCourses(r.id, ids);
      refreshApp();
    } catch (err) {
      alert(err.message);
    }
  }, { once: true });
  dlg.showModal();
}

// 2026-12-17T08:05:00Z → '2026/12/17 16:05'（用瀏覽器的時區，也就是台灣時間）
function fmtDateTime(iso) {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

// 只有 http／https 開頭才做成連結（防止 javascript: 這類網址）
function isSafeUrl(url) {
  return typeof url === 'string' && /^https?:\/\//.test(url);
}