import { signInWithGoogle } from '../auth.js';
import { setTitle } from '../ui.js';

export function render(container) {
  setTitle('登入');
  container.innerHTML = `
    <section class="card center">
      <img src="../icons/icon-192.png" alt="在家好好吃 icon" />
      <h2>在家好好吃</h2>
      <p class="muted">在家好好吃 — 為家人煮的每一餐。食譜收藏、每週排餐、採買清單，從三餐、便當到自製麵包和點心，陪你安排得剛剛好。</p>
      <button id="google-btn" class="btn primary">用 Google 帳號登入</button>
      <p id="msg" class="error"></p>
    </section>`;

  container.querySelector('#google-btn').addEventListener('click', async () => {
    const { error } = await signInWithGoogle();   // 成功的話，瀏覽器會整頁跳到 Google
    if (error) container.querySelector('#msg').textContent = error.message;
  });
}