// js/views/courses.js
import { listCourses, addCourse, renameCourse, setCourseOrder, deleteCourse } from '../api/courses.js';
import { state } from '../auth.js';
import { setTitle, escapeHtml } from '../ui.js';

export async function render(container) {
  setTitle('食譜分類');

  // ① 先放一個「頁面容器」，監聽器掛在它上面；之後只重畫它的內容
  container.innerHTML = `<div id="courses-page"><p class="muted">載入中…</p></div>`;
  const page = container.querySelector('#courses-page');

  let courses = [];
  const reload = async () => { courses = await draw(page); };

  page.addEventListener('submit', async (e) => {
    const form = e.target.closest('form[data-action]');
    if (!form) return;
    e.preventDefault();
    const name = new FormData(form).get('name').trim();
    try {
      if (form.dataset.action === 'add') await addCourse(name, courses.length);
      else await renameCourse(form.closest('li').dataset.id, name);
      await reload();
    } catch (err) {
      showError(page, err);
    }
  });

  page.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const id = btn.closest('li').dataset.id;
    const i = courses.findIndex(c => c.id === id);

    try {
      if (btn.dataset.action === 'delete') {
        const c = courses[i];
        const msg = c.recipeCount
          ? `有 ${c.recipeCount} 道食譜使用「${c.name}」，刪除後這些食譜會失去這個分類（食譜本身不會被刪除）。\n\n確定要刪除嗎？`
          : `確定要刪除「${c.name}」嗎？`;
        if (!confirm(msg)) return;
        await deleteCourse(id);
      } else {
        // ② 上移／下移：先在陣列裡交換位置，再把「順序有變的」重新編號
        const j = btn.dataset.action === 'up' ? i - 1 : i + 1;
        const reordered = [...courses];
        [reordered[i], reordered[j]] = [reordered[j], reordered[i]];
        await Promise.all(
          reordered.map((c, k) => (c.sort_order === k ? null : setCourseOrder(c.id, k)))
        );
      }
      await reload();
    } catch (err) {
      showError(page, err);
    }
  });

  await reload();
}

async function draw(page) {
  let courses;
  try {
    courses = await listCourses();
  } catch (err) {
    page.innerHTML = `<p class="error">${escapeHtml(err.message)}</p>`;
    return [];
  }
  const isOwner = state.role === 'owner';

  page.innerHTML = `
    <p id="msg" class="error"></p>
    ${isOwner ? '' : '<p class="muted">只有家長可以修改分類。</p>'}
    <section class="card flush">
      <ul class="course-list">
        ${courses.map((c, i) => `
          <li data-id="${c.id}">
            ${isOwner
              ? `<form class="inline-form" data-action="rename">
                   <input name="name" required value="${escapeHtml(c.name)}">
                   <button class="btn">改名</button>
                 </form>`
              : `<span class="course-name">${escapeHtml(c.name)}</span>`}
            <span class="muted count">${c.recipeCount} 道</span>
            ${isOwner ? `
              <div class="row-actions">
                <button type="button" class="btn" data-action="up"   aria-label="上移" ${i === 0 ? 'disabled' : ''}>↑</button>
                <button type="button" class="btn" data-action="down" aria-label="下移" ${i === courses.length - 1 ? 'disabled' : ''}>↓</button>
                <button type="button" class="btn danger" data-action="delete">刪除</button>
              </div>` : ''}
          </li>`).join('')}
      </ul>
    </section>
    ${isOwner ? `
      <section class="card">
        <form class="inline-form" data-action="add">
          <input name="name" required placeholder="新增分類，例：早餐">
          <button class="btn primary">新增</button>
        </form>
      </section>` : ''}`;

  return courses;
}

function showError(page, err) {
  page.querySelector('#msg').textContent = err.message;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}