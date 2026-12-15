// js/views/family.js
import { supabase } from '../supabase.js';
import { state } from '../auth.js';
import { setTitle, escapeHtml } from '../ui.js';

const LEVELS = [
  { value: 'avoid',   label: '不吃' },     // 一定要避開
  { value: 'dislike', label: '不喜歡' },   // 可以吃，份量減少
  { value: 'like',    label: '喜歡' },
];
const HEATING = { none: '不需要', microwave: '微波爐', steamer: '蒸飯箱' };
const PORTION = { small: '小', normal: '一般', large: '加大' };

let openId = null;   // 目前展開的是哪一位，重畫後要維持展開

export async function render(container) {
  setTitle('家人設定');
  container.innerHTML = `<p class="muted">載入中…</p>`;

  // ② 事件委派：整頁只掛三個監聽器，掛在 container 上
  const ac = new AbortController();
  const opts = { signal: ac.signal };
  container.addEventListener('submit', (e) => onSubmit(e, container), opts);
  container.addEventListener('click',  (e) => onClick(e, container), opts);
  container.addEventListener('toggle', onToggle, { ...opts, capture: true });

  await refresh(container);

  return () => ac.abort();   // ③ 離開這一頁時，一次移除上面三個監聽器
}

// ── 讀取並畫出整頁 ──
async function refresh(container) {
  // ① 內嵌查詢：家人和他們的喜惡，一次查回來
  const { data, error } = await supabase
    .from('family_people')
    .select('id, display_name, user_id, takes_bento, heating, portion, note, person_food_rules(food, level)')
    .order('sort_order')
    .order('display_name');

  if (error) {
    container.innerHTML = `<p class="error">${escapeHtml(error.message)}</p>`;
    return;
  }

  container.innerHTML = `
    <p id="msg" class="error"></p>
    <section class="card">
      <form data-action="add-person" class="inline-form">
        <input name="displayName" required placeholder="新增家人，例：爸爸">
        <button class="btn primary">新增</button>
      </form>
    </section>
    ${data.map(personCard).join('')}`;
}

function personCard(p) {
  const status = !p.user_id ? '尚未認領'
               : p.user_id === state.user.id ? '我' : '已登入';

  const rules = LEVELS.map(lv => {
    const foods = p.person_food_rules.filter(r => r.level === lv.value);
    const chips = foods.map(r => `
      <span class="chip">${escapeHtml(r.food)}
        <button type="button" class="chip-x" aria-label="刪除"
          data-action="delete-rule" data-person="${p.id}" data-food="${escapeHtml(r.food)}">×</button>
      </span>`).join('');
    return `
      <div class="rule-row">
        <span class="rule-label ${lv.value}">${lv.label}</span>
        ${chips || '<span class="muted">—</span>'}
      </div>`;
  }).join('');

  return `
    <details class="card person" data-id="${p.id}" ${openId === p.id ? 'open' : ''}>
      <summary>
        <strong>${escapeHtml(p.display_name)}</strong>
        <span class="badge">${status}</span>
        ${p.takes_bento ? '<span class="badge">帶便當</span>' : ''}
      </summary>

      <form data-action="save-person" data-id="${p.id}" class="form">
        <label>稱呼 <input name="displayName" required value="${escapeHtml(p.display_name)}"></label>
        <label class="choice">
          <input type="checkbox" name="takesBento" ${p.takes_bento ? 'checked' : ''}> 需要帶便當
        </label>
        <label>便當加熱方式 <select name="heating">${options(HEATING, p.heating)}</select></label>
        <label>飯量 <select name="portion">${options(PORTION, p.portion)}</select></label>
        <label>備註 <input name="note" value="${escapeHtml(p.note ?? '')}"></label>
        <button class="btn primary">儲存</button>
      </form>

      <h3>喜好與忌口</h3>
      ${rules}
      <form data-action="add-rule" data-id="${p.id}" class="inline-form">
        <input name="food" required placeholder="食物，例：洋蔥">
        <select name="level">${LEVELS.map(lv => `<option value="${lv.value}">${lv.label}</option>`).join('')}</select>
        <button class="btn">加入</button>
      </form>

      ${p.user_id ? '' : `
        <button type="button" class="btn danger"
          data-action="delete-person" data-id="${p.id}">刪除這位家人</button>`}
    </details>`;
}

function options(map, current) {
  return Object.entries(map)
    .map(([value, label]) => `<option value="${value}" ${value === current ? 'selected' : ''}>${label}</option>`)
    .join('');
}

// ── 所有表單送出，都由這一個函式處理 ──
async function onSubmit(e, container) {
  const form = e.target.closest('form[data-action]');
  if (!form) return;
  e.preventDefault();

  const f = new FormData(form);
  const id = form.dataset.id;
  let result;

  switch (form.dataset.action) {
    case 'add-person':
      result = await supabase.from('family_people')
        .insert({ household_id: state.household.id, display_name: f.get('displayName').trim() })
        .select('id')
        .single();
      if (!result.error) openId = result.data.id;   // 新增完自動展開，方便接著設定
      break;

    case 'save-person':
      result = await supabase.from('family_people')
        .update({
          display_name: f.get('displayName').trim(),
          takes_bento:  f.get('takesBento') === 'on',   // 沒勾選時 f.get() 是 null
          heating:      f.get('heating'),
          portion:      f.get('portion'),
          note:         f.get('note').trim() || null,
        })
        .eq('id', id);
      break;

    case 'add-rule':
      // ④ upsert：同一個人、同一種食物已經存在，就改成新的等級
      result = await supabase.from('person_food_rules')
        .upsert({ person_id: id, food: f.get('food').trim(), level: f.get('level') });
      break;

    default:
      return;
  }
  await afterWrite(result, container);
}

// ── 所有按鈕點擊，都由這一個函式處理 ──
async function onClick(e, container) {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  let result;

  if (btn.dataset.action === 'delete-rule') {
    result = await supabase.from('person_food_rules')
      .delete()
      .eq('person_id', btn.dataset.person)
      .eq('food', btn.dataset.food);
  } else if (btn.dataset.action === 'delete-person') {
    if (!confirm('確定要刪除這位家人嗎？他的喜好與忌口也會一起刪除。')) return;
    result = await supabase.from('family_people').delete().eq('id', btn.dataset.id);
  } else {
    return;
  }
  await afterWrite(result, container);
}

function onToggle(e) {
  const d = e.target;
  if (!d.matches('details.person')) return;
  if (d.open) openId = d.dataset.id;
  else if (openId === d.dataset.id) openId = null;
}

async function afterWrite({ error }, container) {
  if (error) {
    container.querySelector('#msg').textContent = error.message;
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  await refresh(container);   // 寫入成功 → 重新讀取 → 重畫
}