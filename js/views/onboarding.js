import { supabase } from '../supabase.js';
import { setTitle, escapeHtml, refreshApp } from '../ui.js';

export function render(container) {
  setTitle('開始使用');
  container.innerHTML = `
    <section class="card">
      <h2>建立新家庭</h2>
      <form id="create-form" class="form">
        <label>家庭名稱 <input name="name" required placeholder="例：黃家"></label>
        <label>你的稱呼 <input name="displayName" required placeholder="例：媽媽"></label>
        <button class="btn primary">建立</button>
      </form>
    </section>

    <section class="card">
      <h2>加入家人的家庭</h2>
      <form id="code-form" class="form">
        <label>邀請碼 <input name="code" required autocomplete="off" placeholder="家人給你的 8 碼"></label>
        <button class="btn">查詢</button>
      </form>
      <div id="join-area"></div>
    </section>

    <p id="msg" class="error"></p>`;

  const msg = container.querySelector('#msg');
  const showError = (err) => { msg.textContent = err.message; };

  // ── 建立新家庭 ──
  container.querySelector('#create-form').addEventListener('submit', async (e) => {
    e.preventDefault();                          // ① 不要讓表單真的送出（會整頁重新載入）
    msg.textContent = '';
    const form = new FormData(e.target);
    const btn = e.submitter;
    btn.disabled = true;                         // ② 避免連點建立兩次

    const { error } = await supabase.rpc('create_household', {
      p_name: form.get('name'),
      p_display_name: form.get('displayName'),
    });

    btn.disabled = false;
    if (error) return showError(error);          // ③ RPC 裡 raise exception 的中文訊息會出現在這裡
    refreshApp();
  });

  // ── 輸入邀請碼 → 預覽 ──
  container.querySelector('#code-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.textContent = '';
    const code = new FormData(e.target).get('code').trim();

    const { data, error } = await supabase.rpc('preview_invite', { p_invite_code: code });
    if (error) return showError(error);
    if (data.length === 0) return showError(new Error('找不到這個邀請碼'));

    renderJoin(container.querySelector('#join-area'), code, data, showError);
  });
}

// ── 預覽結果：選「我是誰」→ 加入 ──
function renderJoin(area, code, rows, showError) {
  const householdName = rows[0].household_name;
  const people = rows.filter(r => r.person_id);  // ④ 沒有可認領的人時，會有一列 person_id 是 null

  area.innerHTML = `
    <form id="join-form" class="form">
      <p>要加入「<strong>${escapeHtml(householdName)}</strong>」，你是誰？</p>
      ${people.map(p => `
        <label class="choice">
          <input type="radio" name="who" value="${p.person_id}"> ${escapeHtml(p.display_name)}
        </label>`).join('')}
      <label class="choice">
        <input type="radio" name="who" value="new" ${people.length ? '' : 'checked'}> 名單上沒有我，新增自己
      </label>
      <label id="new-name">你的稱呼 <input name="displayName" placeholder="例：Jade"></label>
      <button class="btn primary">加入</button>
    </form>`;

  const form = area.querySelector('#join-form');
  const newName = form.querySelector('#new-name');
  const sync = () => { newName.hidden = form.who.value !== 'new'; };   // 選「新增自己」才顯示稱呼欄
  form.addEventListener('change', sync);
  sync();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const who = form.who.value;
    if (!who) return showError(new Error('請先選擇你是誰'));

    const { error } = await supabase.rpc('join_household', {
      p_invite_code: code,
      p_display_name: who === 'new' ? form.displayName.value : null,
      p_claim_person_id: who === 'new' ? null : who,
    });
    if (error) return showError(error);
    refreshApp();
  });
}