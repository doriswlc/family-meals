// js/views/family.js
import { supabase } from '../supabase.js';
import { state } from '../auth.js';
import { setTitle, escapeHtml, refreshApp } from '../ui.js';   // 🔄 加 refreshApp
import { setMealPresence } from '../api/people.js';                 // 🆕
import { MEAL_TYPES } from '../constants.js';                       // 🆕
import { WEEKDAY, weekdayOrder } from '../dates.js';                // 🆕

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
  container.addEventListener('change', (e) => onChange(e, container), opts);   // 🆕

  await refresh(container);

  return () => ac.abort();   // ③ 離開這一頁時，一次移除上面三個監聽器
}

// ── 讀取並畫出整頁 ──
async function refresh(container) {
  // ① 內嵌查詢：家人和他們的喜惡，一次查回來
  // 🔄 兩個查詢同時發出，等兩個都回來
  const [peopleRes, membersRes] = await Promise.all([
    supabase
      .from('family_people')
      .select('id, display_name, user_id, takes_bento, bento_prep_weekdays, heating, portion, note, person_food_rules(food, level), person_meal_absences(weekday, meal_type)')
      .order('sort_order')
      .order('display_name'),
    supabase
      .from('household_members')
      .select('user_id, role'),
  ]);
  const error = peopleRes.error ?? membersRes.error;
  const data = peopleRes.data;
  const roleOf = new Map((membersRes.data ?? []).map(m => [m.user_id, m.role]));   // user_id → role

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
    ${data.map(p => personCard(p, roleOf)).join('')}`;
}

function personCard(p, roleOf) {                                   // 🔄 多一個參數
  const isMe = p.user_id === state.user.id;
  const status = !p.user_id ? '尚未認領' : isMe ? '我' : '已登入';
  const isOwner = roleOf.get(p.user_id) === 'owner';               // 🆕
  const canManage = state.role === 'owner' && p.user_id && !isMe;  // 🆕 我是家長，而且對方是別的已登入家人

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
        ${isOwner ? '<span class="badge owner">家長</span>' : ''}
        ${p.takes_bento ? `<span class="badge">帶便當${prepText(p)}</span>` : ''}
      </summary>

      <form data-action="save-person" data-id="${p.id}" class="form">
        <label>稱呼 <input name="displayName" required value="${escapeHtml(p.display_name)}"></label>
        <div class="inline-row bento-row">
          <label class="choice">
            <input type="checkbox" name="takesBento" ${p.takes_bento ? 'checked' : ''}> 需要帶便當
          </label>
          <label class="inline-field heating-field">加熱 <select name="heating">${options(HEATING, p.heating)}</select></label>
        </div>
        <fieldset class="prep-field">
          <legend>哪幾天做便當 <span class="muted">（全勾＝前一晚做）</span></legend>
          <div class="weekday-picks">
            ${weekdayOrder().map(d => `
              <label class="pick">
                <input type="checkbox" name="prepWeekdays" value="${d}" ${p.bento_prep_weekdays.includes(d) ? 'checked' : ''}> ${WEEKDAY[d]}
              </label>`).join('')}
          </div>
        </fieldset>
        <label class="inline-field">飯量 <select name="portion">${options(PORTION, p.portion)}</select></label>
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
      ${mealGrid(p)}

      ${p.user_id ? '' : `
        <button type="button" class="btn danger"
          data-action="delete-person" data-id="${p.id}">刪除這位家人</button>`}
      ${canManage ? `
        <div class="actions">
          <button type="button" class="btn" data-action="transfer-owner"
            data-user="${p.user_id}" data-name="${escapeHtml(p.display_name)}">設為家長</button>
          <button type="button" class="btn danger" data-action="remove-member"
            data-user="${p.user_id}" data-name="${escapeHtml(p.display_name)}">移除帳號</button>
        </div>` : ''}
    </details>`;
}

function options(map, current) {
  return Object.entries(map)
    .map(([value, label]) => `<option value="${value}" ${value === current ? 'selected' : ''}>${label}</option>`)
    .join('');
}

// 🆕 勾選的星期幾 → 數字陣列；一個都沒勾，就當作每天（前一晚做）
function prepWeekdays(f) {
  const days = f.getAll('prepWeekdays').map(Number);
  return days.length ? days : [0, 1, 2, 3, 4, 5, 6];
}

// 🆕 不是每天做的人，摘要列寫出哪幾天做，例如「帶便當・日、三做」
function prepText(p) {
  if (p.bento_prep_weekdays.length === 7) return '';
  return `・${weekdayOrder().filter(d => p.bento_prep_weekdays.includes(d)).map(d => WEEKDAY[d]).join('、')}做`;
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
          heating:      f.get('takesBento') === 'on' ? f.get('heating') : 'none',   // 不帶便當，加熱方式就沒有意義),
          bento_prep_weekdays: prepWeekdays(f),   // 🆕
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
  } else if (btn.dataset.action === 'remove-member') {
    if (!confirm(`確定要移除「${btn.dataset.name}」的帳號嗎？\n他的喜好與忌口會保留，之後可以用邀請碼重新認領。`)) return;
    result = await supabase.rpc('remove_member', { p_user_id: btn.dataset.user });
  } else if (btn.dataset.action === 'transfer-owner') {
    if (!confirm(`確定要把家長身分轉給「${btn.dataset.name}」嗎？轉移後你會變成一般成員。`)) return;
    result = await supabase.rpc('transfer_ownership', { p_user_id: btn.dataset.user });
    if (!result.error) { refreshApp(); return; }   // 我的 role 變了，要重新讀取整個 app 的狀態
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

// 星期 × 餐別的勾選表；有勾＝在家吃
function mealGrid(p) {
  const absent = new Set(p.person_meal_absences.map(a => `${a.weekday}|${a.meal_type}`));
  const days = weekdayOrder();
  const meals = MEAL_TYPES.filter(m => m.value !== 'bento' || p.takes_bento);   // 不帶便當的人，沒有便當那一列

  return `
    <h3>在家用餐（取消勾選＝那一餐不在家）</h3>
    <table class="meal-grid">
      <tr><th></th>${days.map(d => `<th>${WEEKDAY[d]}</th>`).join('')}</tr>
      ${meals.map(m => `
        <tr>
          <th>${m.label}</th>
          ${days.map(d => `
            <td>
              <input type="checkbox" aria-label="${WEEKDAY[d]}${m.label}"
                data-action="toggle-meal" data-person="${p.id}" data-weekday="${d}" data-meal="${m.value}"
                ${absent.has(`${d}|${m.value}`) ? '' : 'checked'}>
            </td>`).join('')}
        </tr>`).join('')}
    </table>`;
}

// 勾選表：樂觀更新（畫面已經先變了，只有失敗才改回來）
async function onChange(e, container) {
  const cb = e.target.closest('input[data-action="toggle-meal"]');
  if (!cb) return;
  const present = cb.checked;
  try {
    await setMealPresence(cb.dataset.person, Number(cb.dataset.weekday), cb.dataset.meal, present);
  } catch (err) {
    cb.checked = !present;
    container.querySelector('#msg').textContent = `更新失敗：${err.message}`;
  }
}