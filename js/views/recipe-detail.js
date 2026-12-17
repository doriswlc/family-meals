// js/views/recipe-detail.js
import { getRecipe, deleteRecipe, saveRecipe, listRevisions,
         setRecipePublic, addToLibrary, removeFromLibrary, setRecipeCourses } from '../api/recipes.js';
import { listCourses } from '../api/courses.js';
import { setTitle, escapeHtml, fmtQtyRange, refreshApp } from '../ui.js';
import { diffSnapshots } from '../recipe-diff.js';
import { state } from '../auth.js';

export async function render(container, params) {
  setTitle('食譜');

  let r, revisions;
  try {
    // 🔄 食譜和修改紀錄同時讀
    [r, revisions] = await Promise.all([getRecipe(params.id), listRevisions(params.id)]);
  } catch (err) {
    container.innerHTML = `<section class="card"><p class="error">${escapeHtml(err.message)}</p></section>`;
    return;
  }
  if (!r) {
    container.innerHTML = `<section class="card"><p>找不到這份食譜。<a href="#/recipes">回食譜列表</a></p></section>`;
    return;
  }

  r.revisions = revisions;               // 還原時要用
  const canEdit = r.mine || r.inLibrary; // 自家的，或加入食譜庫的公版
  setTitle(r.name);
  const steps = (r.steps ?? '').split('\n').map(s => s.trim()).filter(Boolean);   // 一行一個步驟

  // 🔄 整頁包在 .recipe-page 裡：監聽器掛在它上面，換頁時跟著一起消失
  container.innerHTML = `
    <div class="recipe-page">
      <section class="card">
        <h2>${escapeHtml(r.name)}</h2>
        <p class="muted">${r.servings} 人份 ${statusBadges(r)}</p>
        ${r.recipe_courses.length ? `<p class="tag-line">${r.recipe_courses.map(c => `<span class="chip">${escapeHtml(c.name)}</span>`).join('')}</p>` : ''}
      </section>

      <section class="card">
        <h2>食材</h2>
        ${r.recipe_ingredients.length
          ? `<ul class="ing-list">${r.recipe_ingredients.map(i => `
              <li>
                <span>${escapeHtml(i.name)}</span>
                <span class="muted">${fmtQtyRange(i.quantity, i.quantity_max)} ${escapeHtml(i.unit ?? '')}</span>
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

// 名稱旁的狀態標示
function statusBadges(r) {
  if (r.mine) return r.is_public ? '<span class="badge">已公開</span>' : '';
  return `<span class="badge">公版</span>${r.inLibrary ? '' : ' <span class="badge warn">還沒加入我的食譜庫</span>'}`;
}

// 依「自家的／加入的公版／還沒加入的公版」顯示不同按鈕
function actionButtons(r, isOwner) {
  const back = '<a class="btn" href="#/recipes">回列表</a>';

  if (r.mine) return `
    <a class="btn primary" href="#/recipes/${r.id}/edit">編輯</a>
    ${isOwner ? `<button class="btn" data-action="${r.is_public ? 'unpublish' : 'publish'}">${r.is_public ? '取消公開' : '公開成公版'}</button>` : ''}
    ${r.is_public ? '' : '<button class="btn danger" data-action="delete">刪除</button>'}
    ${back}`;

  if (r.inLibrary) return `
    <a class="btn primary" href="#/recipes/${r.id}/edit">編輯</a>
    <button class="btn" data-action="courses">設定分類</button>
    <button class="btn danger" data-action="remove">從我的食譜庫移除</button>
    ${back}`;

  return `<button class="btn primary" data-action="add">加入我的食譜庫</button>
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

// 每個按鈕要做的事
const ACTIONS = {
  async delete(r) {
    if (!confirm(`確定要刪除「${r.name}」嗎？\n菜單裡用到這道菜的地方也會一起移除。`)) return;
    await deleteRecipe(r.id);
    location.hash = '#/recipes';
  },
  async publish(r) {
    if (!confirm('公開之後，所有家庭都看得到這道食譜，也可以加入他們的食譜庫並修改（會留下紀錄）。\n有家庭加入之後，就不能取消公開，也不能刪除。\n\n確定要公開嗎？')) return;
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