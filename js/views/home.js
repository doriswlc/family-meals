// js/views/home.js
import { state, signOut } from '../auth.js';
import { setTitle, escapeHtml, refreshApp } from '../ui.js';
import { supabase } from '../supabase.js';
import { listSlots } from '../api/plan.js';                 // 🆕
import { listItems } from '../api/shopping.js';             // 🆕
import { loadWeekData } from '../week-data.js';             // 🆕
import { MEAL_TYPES } from '../constants.js';               // 🆕
import { toISODate, addDays, startOfWeek, formatDay } from '../dates.js';   // 🆕

const MEAL_LABEL = Object.fromEntries(MEAL_TYPES.map(m => [m.value, m.label]));   // 'bento' → '便當'
const MEAL_ORDER = Object.fromEntries(MEAL_TYPES.map((m, i) => [m.value, i]));
const sortMeals = (slots) => [...slots].sort((a, b) => MEAL_ORDER[a.meal_type] - MEAL_ORDER[b.meal_type]);

export function render(container) {
  setTitle(state.household.name);
  const isOwner = state.role === 'owner';

  const today = new Date();
  const todayISO = toISODate(today);
  const weekStart = startOfWeek(today);
  const fromISO = toISODate(weekStart);
  const toISO = toISODate(addDays(weekStart, 6));

  // ① 先畫骨架：不用等資料，畫面馬上出現
  container.innerHTML = `
    <section class="card">
      <h2>嗨，${escapeHtml(state.me?.display_name ?? '')}</h2>
      <p class="muted">今天是 ${formatDay(today)}</p>
    </section>

    ${isOwner ? `
      <section class="card">
        <h2>👩‍🍳 掌廚</h2>
        <div class="quick-links">
          <a class="btn" href="#/recipes/new">＋ 新增食譜</a>
          <a class="btn" href="#/recipes/import">貼上匯入</a>
          <a class="btn" href="#/plan">排菜單</a>
          <a class="btn" href="#/shopping">採買清單</a>
        </div>
        <ul id="overview" class="overview"><li class="muted">載入中…</li></ul>
      </section>` : ''}

    <section class="card">
      <h2>今天的菜單</h2>
      <div id="today"><p class="muted">載入中…</p></div>
    </section>

    <section class="card">
      <h2>我這週的用餐</h2>
      <div id="my-week"><p class="muted">載入中…</p></div>
    </section>

    <h2 class="section-title">設定</h2>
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
    <p class="muted">${escapeHtml(state.user.email)}</p>
    <div class="actions">
      <button id="logout-btn" class="btn">登出</button>
      <button id="leave-btn" class="btn danger">退出家庭</button>
    </div>`;

  // ② 再填資料：不 await，每一區各自載入、各自處理失敗
  const todayEl = container.querySelector('#today');
  const myWeekEl = container.querySelector('#my-week');
  listSlots(fromISO, toISO)
    .then(slots => {
      todayEl.innerHTML = todayHtml(slots.filter(s => s.slot_date === todayISO));
      myWeekEl.innerHTML = myWeekHtml(slots, weekStart, todayISO);
    })
    .catch(err => {
      todayEl.innerHTML = myWeekEl.innerHTML = `<p class="muted">讀取失敗：${escapeHtml(err.message)}</p>`;
    });

  if (isOwner) showOverview(container.querySelector('#overview'), fromISO, toISO, weekStart, todayISO);

  // ── 以下跟原本一樣 ──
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

// 🆕 今天的菜單：每一餐一行，菜名連到食譜
function todayHtml(slots) {
  if (slots.length === 0) return '<p class="muted">今天還沒排菜。</p>';
  return `<ul class="today-list">${sortMeals(slots).map(s => `
    <li>
      <span class="meal-tag">${MEAL_LABEL[s.meal_type]}</span>
      <span>${s.recipes.length
        ? s.recipes.map(r => `<a href="#/recipes/${r.id}">${escapeHtml(r.name)}</a>`).join('、')
        : `<span class="muted">${escapeHtml(s.note || '還沒選菜')}</span>`}</span>
      <span class="muted">${s.personIds.includes(state.me?.id) ? '你要吃' : '你不在'}</span>
    </li>`).join('')}</ul>`;
}

// 🆕 我這週的用餐：7 天，每天列出我有吃的餐
function myWeekHtml(slots, weekStart, todayISO) {
  return `<ul class="my-week">${Array.from({ length: 7 }, (_, i) => {
    const d = addDays(weekStart, i);
    const iso = toISODate(d);
    const day = sortMeals(slots.filter(s => s.slot_date === iso));
    const mine = day.filter(s => s.personIds.includes(state.me?.id)).map(s => MEAL_LABEL[s.meal_type]);
    const text = day.length === 0 ? '<span class="muted">還沒排</span>'
      : mine.length ? escapeHtml(mine.join('、'))
      : '<span class="muted">都不在家吃</span>';
    return `<li class="${iso === todayISO ? 'today' : ''}"><span>${formatDay(d)}</span><span>${text}</span></li>`;
  }).join('')}</ul>`;
}

// 🆕 家長的概況：本週還沒排的天數、採買清單、自製食材
async function showOverview(el, fromISO, toISO, weekStart, todayISO) {
  try {
    const [items, week] = await Promise.all([listItems(fromISO), loadWeekData(fromISO, toISO)]);

    const planned = new Set(week.slots.map(s => s.slot_date));
    const restDays = Array.from({ length: 7 }, (_, i) => toISODate(addDays(weekStart, i)))
      .filter(iso => iso >= todayISO);                       // 只看今天以後，過去的不用排了
    const emptyDays = restDays.filter(iso => !planned.has(iso)).length;
    const left = items.filter(i => !i.is_checked).length;
    const pendingSubs = week.subs.filter(s => s.add === undefined).length;

    el.innerHTML = [
      emptyDays
        ? `<li>本週剩下 ${restDays.length} 天，還有 <strong>${emptyDays}</strong> 天沒排菜 <a href="#/plan">去排</a></li>`
        : '<li>本週剩下的每一天都排好了 👍</li>',
      items.length === 0
        ? '<li>本週還沒有採買清單 <a href="#/shopping">去產生</a></li>'
        : left
          ? `<li>採買清單還有 <strong>${left}</strong> 項沒買 <a href="#/shopping">去看</a></li>`
          : '<li>採買清單都買齊了 👍</li>',
      pendingSubs
        ? `<li>有 <strong>${pendingSubs}</strong> 樣自製食材還沒決定要不要買 <a href="#/shopping">去決定</a></li>`
        : '',
    ].join('');
  } catch (err) {
    console.error(err);
    el.innerHTML = '<li class="muted">概況暫時讀不到（可能是離線）</li>';   // 概況只是輔助，不影響其他區
  }
}