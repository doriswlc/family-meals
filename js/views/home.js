import { state, signOut } from '../auth.js';
import { setTitle, escapeHtml, refreshApp } from '../ui.js';

export function render(container) {
  setTitle(state.household.name);
  container.innerHTML = `
    <section class="card">
      <h2>嗨，${escapeHtml(state.me?.display_name ?? '')}</h2>
      <p class="muted">${escapeHtml(state.user.email)}</p>
    </section>

    <section class="card">
      <h2>邀請家人</h2>
      <p class="muted">把邀請碼傳給家人，他們用 Google 登入後輸入就能加入：</p>
      <p class="invite-code">${escapeHtml(state.household.invite_code)}</p>
      <button id="copy-btn" class="btn">複製邀請碼</button>
    </section>
    <a class="card card-link" href="#/family">
      <h2>👪 家人設定</h2>
      <p class="muted">便當、飯量、喜好與忌口</p>
    </a>

    <button id="logout-btn" class="btn">登出</button>`;

  container.querySelector('#copy-btn').addEventListener('click', async (e) => {
    await navigator.clipboard.writeText(state.household.invite_code);
    e.target.textContent = '已複製 ✓';
  });

  container.querySelector('#logout-btn').addEventListener('click', async () => {
    await signOut();
    refreshApp();
  });
}