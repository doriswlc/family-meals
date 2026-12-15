// js/views/home.js
import { supabase } from '../supabase.js';
import { setTitle } from '../ui.js';

export async function render(container) {
  setTitle('首頁');
  container.innerHTML = `
    <section class="card">
      <h2>連線檢查</h2>
      <p id="db-check" class="muted">檢查中…</p>
    </section>`;

  const el = container.querySelector('#db-check');
  const { error } = await supabase.from('recipes').select('id').limit(1);

  if (error?.code === '42501') {
    el.textContent = '✅ 已連上 Supabase；未登入時讀不到資料（權限設定正確）';
  } else if (error) {
    el.textContent = `⚠️ 連線有問題：${error.message}`;
  } else {
    el.textContent = '❗ 未登入卻讀得到資料，請檢查 GRANT 設定';
  }
}