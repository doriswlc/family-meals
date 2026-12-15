import { signInWithGoogle } from '../auth.js';
import { setTitle } from '../ui.js';

export function render(container) {
  setTitle('登入');
  container.innerHTML = `
    <section class="card center">
      <h2>歡迎使用家庭飲食</h2>
      <p class="muted">全家一起管理食譜、菜單和採買清單</p>
      <button id="google-btn" class="btn primary">用 Google 帳號登入</button>
      <p id="msg" class="error"></p>
    </section>`;

  container.querySelector('#google-btn').addEventListener('click', async () => {
    const { error } = await signInWithGoogle();   // 成功的話，瀏覽器會整頁跳到 Google
    if (error) container.querySelector('#msg').textContent = error.message;
  });
}