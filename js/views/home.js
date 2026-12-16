import { state, signOut } from '../auth.js';
import { setTitle, escapeHtml, refreshApp } from '../ui.js';
import { supabase } from '../supabase.js';   // 🆕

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
    <a class="card card-link" href="#/courses">
      <h2>🏷️ 食譜分類</h2>
      <p class="muted">便當主菜、午晚餐、湯品…</p>
    </a>

    <div class="actions">
      <button id="logout-btn" class="btn">登出</button>
      <button id="leave-btn" class="btn danger">退出家庭</button>
    </div>`;

  container.querySelector('#copy-btn').addEventListener('click', async (e) => {
    await navigator.clipboard.writeText(state.household.invite_code);
    e.target.textContent = '已複製 ✓';
  });

  container.querySelector('#logout-btn').addEventListener('click', async () => {
    await signOut();
    refreshApp();
  });

  container.querySelector('#leave-btn').addEventListener('click', async () => {
    if (!confirm('確定要退出這個家庭嗎？')) return;

    let { error } = await supabase.rpc('leave_household');

    // 最後一位成員：資料庫要求再確認一次
    if (error?.hint === 'CONFIRM_DELETE') {
      const typed = prompt(
        `你是最後一位已登入的成員，退出會刪除整個家庭，包括所有食譜和菜單，而且無法復原。\n\n` +
        `請輸入家庭名稱「${state.household.name}」確認：`
      );
      if (typed !== state.household.name) {
        alert('名稱不符，已取消。');
        return;
      }
      ({ error } = await supabase.rpc('leave_household', { p_delete_household: true }));
    }

    if (error) {
      alert(error.message);
      return;
    }
    refreshApp();
  });
}