// js/views/home.js
import { state, signOut } from '../auth.js';
import { setTitle, escapeHtml, refreshApp, fmtQty } from '../ui.js';
import { supabase } from '../supabase.js';
import { listSlots } from '../api/plan.js';                 // 🆕
import { listItems } from '../api/shopping.js';             // 🆕
import { listPeople, listOverrides, setPresenceOnDate } from '../api/people.js';   // 🆕 13c
import { isPresent } from '../presence.js';                                        // 🆕 13c
import { loadWeekData } from '../week-data.js';             // 🆕
import { MEAL_TYPES } from '../constants.js';               // 🆕
import { toISODate, parseISODate, addDays, startOfWeek, formatDay } from '../dates.js';
import { bentoTasks } from '../bento-prep.js';   // 🆕 13d
import { thawList } from '../thaw.js';                     // 🆕 14c
import { listRecipes } from '../api/recipes.js';           // 🆕 14c
import { listInventory, moveInventory, moveInventoryFifo,
         listConversions, saveConversion } from '../api/inventory.js';   // 🔄 15b
import { sumIn } from '../units.js';                                     // 🆕 15b
import { roundUp } from '../shopping.js';                                // 🆕 15b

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
        <div id="todo"></div>
        <div id="thaw"></div>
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

  // 🔄 抽成函式：登記之後要重讀
  const loadMine = async () => {
    try {
      const [slots, people, overrides] = await Promise.all([
        listSlots(fromISO, toISO), listPeople(), listOverrides(fromISO, toISO)]);
      const me = people.find(p => p.id === state.me?.id);
      todayEl.innerHTML = todayHtml(slots.filter(s => s.slot_date === todayISO));
      myWeekEl.innerHTML = me
        ? myWeekHtml(slots, me, overrides, weekStart, todayISO)
        : '<p class="muted">找不到你的家人資料。</p>';
    } catch (err) {
      todayEl.innerHTML = myWeekEl.innerHTML = `<p class="muted">讀取失敗：${escapeHtml(err.message)}</p>`;
    }
  };
  loadMine();

  // 🆕 點一下切換在家／不在家
  myWeekEl.addEventListener('click', async (e) => {
    const chip = e.target.closest('button[data-meal]');
    if (!chip) return;
    chip.disabled = true;
    try {
      await setPresenceOnDate(state.me.id, chip.dataset.date, chip.dataset.meal, chip.dataset.present !== 'true');
      await loadMine();   // 重畫（按鈕會換成新的，不用自己恢復）
    } catch (err) {
      alert(err.message);
      chip.disabled = false;
    }
  });

  if (isOwner) showOverview(container.querySelector('#overview'), fromISO, toISO, weekStart, todayISO);
  if (isOwner) showTodo(container.querySelector('#todo'), today, todayISO);   // 🆕 13d
  // 🔄 14d：監聽器在這裡掛一次；showThaw 每次只重畫內容
  const thawEl = container.querySelector('#thaw');
  if (isOwner) showThaw(thawEl, today, todayISO);
  thawEl?.addEventListener('click', async (e) => {
    // 🆕 15b：單位對不上時，就地設定換算
    const conv = e.target.closest('button[data-conv]');
    if (conv) {
      const { conv: name, unit, base } = conv.dataset;
      const input = prompt(`「${name}」1 ${unit} 大約是幾${base}？`);
      if (input === null) return;
      const factor = Number(input);
      if (!(factor > 0)) { alert('請輸入大於 0 的數字'); return; }
      try {
        await saveConversion({ name, unit, base_unit: base, factor });
        await showThaw(thawEl, today, todayISO);
      } catch (err) {
        alert(err.message);
      }
      return;
    }
    const btn = e.target.closest('button[data-name]');
    if (!btn) return;
    const { name, ids, total, unit, need, whole } = btn.dataset;

    btn.disabled = true;
    try {
      if (ids) {
        // 🆕 有數量：先移最舊的，不夠再移下一筆
        const input = prompt(`「${name}」要移多少${unit}到冷藏？\n（冷凍總共有 ${total} ${unit}，會先拿最舊的）`, need);
        if (input === null) { btn.disabled = false; return; }
        const amount = Number(input);
        if (!(amount > 0)) { alert('請輸入大於 0 的數字'); btn.disabled = false; return; }
        const moved = await moveInventoryFifo(ids.split(','), amount, 'fridge');
        if (moved < amount) alert(`冷凍只夠移 ${moved} ${unit}`);
      } else {
        // 沒記數量：整包移（14d 的做法）
        if (!confirm(`「${name}」沒有記數量，要整包移到冷藏嗎？`)) { btn.disabled = false; return; }
        await moveInventory(whole, null, 'fridge');
      }
      await showThaw(thawEl, today, todayISO);       // 重畫：顯示「✓ 今天已移」
    } catch (err) {
      alert(err.message);
      btn.disabled = false;
    }
  });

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

// 🔄 我這週的用餐：每天一排餐別按鈕，點一下切換在家／不在家
const MY_MEALS = MEAL_TYPES.map(m => m.value).filter(v => v !== 'snack');   // 點心不用登記

function myWeekHtml(slots, me, overrides, weekStart, todayISO) {
  return `<ul class="my-week">${Array.from({ length: 7 }, (_, i) => {
    const d = addDays(weekStart, i);
    const iso = toISODate(d);
    const chips = MY_MEALS
      .filter(type => type !== 'bento' || me.takes_bento)
      .map(type => {
        const daySlots = slots.filter(s => s.slot_date === iso && s.meal_type === type);
        const planned = daySlots.length > 0;
        // 已經排好的餐：看出席者；還沒排的：看預設規則
        const present = planned
          ? daySlots.some(s => s.personIds.includes(me.id))
          : isPresent(me, iso, type, overrides);
        return `<button type="button" class="meal-chip ${present ? 'on' : 'off'} ${planned ? 'planned' : ''}"
            data-date="${iso}" data-meal="${type}" data-present="${present}"
            aria-pressed="${present}" ${iso < todayISO ? 'disabled' : ''}>${MEAL_LABEL[type]}</button>`;
      }).join('');
    return `<li class="${iso === todayISO ? 'today' : ''}"><span>${formatDay(d)}</span><span class="meal-chips">${chips}</span></li>`;
  }).join('')}</ul>
  <p class="muted">點一下切換：有底色＝在家吃，劃線＝不在家。粗框＝已經排好菜。</p>`;
}

// 🆕 今天要做的便當：明天起 7 天內的便當，準備日是今天的
async function showTodo(el, today, todayISO) {
  try {
    const [slots, people] = await Promise.all([
      listSlots(toISODate(addDays(today, 1)), toISODate(addDays(today, 7))),
      listPeople(),
    ]);
    const tasks = bentoTasks(slots, people, todayISO);
    if (tasks.length === 0) return;                      // 今天不用做便當：這區不顯示

    const total = tasks.reduce((n, t) => n + t.boxes, 0);
    el.innerHTML = `
      <h3>🍱 今天要做的便當，共 ${total} 盒</h3>
      <ul class="todo-list">${tasks.map(t => `
        <li>
          <div>
            <strong>${formatDay(parseISODate(t.slot.slot_date))}</strong>
            ${t.slot.recipes.length
              ? t.slot.recipes.map(r => `<a href="#/recipes/${r.id}">${escapeHtml(r.name)}</a>`).join('、')
              : escapeHtml(t.slot.note ?? '')}
          </div>
          <div class="muted">
            ${t.names.map(escapeHtml).join('、')}${t.extra ? `${t.names.length ? '，' : ''}另外多做 ${t.extra} 盒` : ''}（${t.boxes} 盒）
          </div>
        </li>`).join('')}</ul>`;
  } catch (err) {
    console.error(err);   // 輔助資訊：失敗就不顯示
  }
}

// 🔄 14d：今天要移到冷藏解凍的食材，可以只移需要的量
async function showThaw(el, today, todayISO) {
  try {
    // 便當最多提前 7 天做，再往前一天解凍，所以讀到 8 天後
    const [slots, people, recipes, stock, rules] = await Promise.all([
      listSlots(toISODate(addDays(today, 1)), toISODate(addDays(today, 8))),
      listPeople(),
      listRecipes(),
      listInventory(),
      listConversions().catch(() => []),      // 🆕 15b：換算讀不到就當沒設定
    ]);
    const list = thawList(slots, people, new Map(recipes.map(r => [r.id, r])), stock, todayISO);
    el.innerHTML = list.length === 0 ? '' : `
      <h3>🧊 今天要移到冷藏解凍</h3>
      <ul class="todo-list">${list.map(t => thawItemHtml(t, rules)).join('')}</ul>`;
  } catch (err) {
    console.error(err);   // 輔助資訊：失敗就不顯示
  }
}

// 🆕 14d：數量清單 → 「7 片、300 克」
const qtyText = (list) => list
  .map(x => x.quantity == null ? '（沒記數量）' : `${fmtQty(x.quantity)} ${x.unit ?? ''}`)
  .join('、');

// 🔄 15b：需要量、已移量都換算成冷凍那包的單位；換不過去時提供「設定換算」
function thawItemHtml(t, rules) {
  const withQty = t.frozen.filter(r => r.quantity != null);
  const units = [...new Set(withQty.map(r => r.unit ?? ''))];
  const needIn = (u) => sumIn(t.need, u, t.name, rules);        // 換不過去是 undefined

  // 用哪個單位：優先選「需要量換得過去」的，預設值才算得出來
  const unit = units.find(u => needIn(u) !== undefined) ?? units[0];
  const rows = withQty.filter(r => (r.unit ?? '') === unit);    // 已照入庫日排好：舊的在前

  // 預設值＝需要量 − 今天已經移過的（都換成同一個單位），整數單位無條件進位
  const need = unit === undefined ? undefined : needIn(unit);
  const moved = sumIn(t.moved.filter(r => r.quantity != null), unit, t.name, rules) ?? 0;
  const needLeft = need === undefined ? 0 : roundUp(Math.max(0, need - moved), unit);
  const total = rows.reduce((n, r) => n + r.quantity, 0);

  // 冷凍是「包」、食譜是「片」，又還沒設定換算 → 提供設定按鈕
  const needUnit = t.need[0]?.unit;
  const askConv = rows.length > 0 && need === undefined && needUnit !== undefined && needUnit !== unit;

  const uses = t.uses.map(u => `
    ${formatDay(parseISODate(u.slot.slot_date))} ${MEAL_LABEL[u.slot.meal_type]}：${escapeHtml(u.recipeName)}
    ${u.who.length ? `（${u.who.map(escapeHtml).join('、')}）` : ''}`).join('<br>');

  const button = rows.length
    ? `<button type="button" class="btn small" data-name="${escapeHtml(t.name)}"
         data-ids="${rows.map(r => r.id).join(',')}" data-total="${total}"
         data-unit="${escapeHtml(unit)}" data-need="${needLeft || ''}">
         ${t.moved.length ? '再移一些' : '移到冷藏'}</button>`
    : t.frozen.length
      ? `<button type="button" class="btn small" data-name="${escapeHtml(t.name)}" data-whole="${t.frozen[0].id}">
           ${t.moved.length ? '再移一包' : '移到冷藏'}</button>`
      : '';

  return `
    <li>
      <div class="thaw-head">
        <strong>${escapeHtml(t.name)}</strong>
        ${t.need.length ? `<span>需要約 ${qtyText(t.need)}${need !== undefined && unit !== needUnit ? `（約 ${fmtQty(roundUp(need, unit))} ${escapeHtml(unit)}）` : ''}</span>` : ''}
      </div>
      <div class="muted">${uses}</div>
      ${t.moved.length ? `<div class="ok">✓ 今天已移到冷藏 ${qtyText(t.moved)}</div>` : ''}
      ${t.frozen.length ? `
        <div class="thaw-actions">
          <span class="muted">冷凍還有 ${qtyText(t.frozen)}</span>
          ${askConv ? `<button type="button" class="btn small" data-conv="${escapeHtml(t.name)}"
              data-unit="${escapeHtml(unit)}" data-base="${escapeHtml(needUnit)}">設定換算</button>` : ''}
          ${button}
        </div>` : ''}
    </li>`;
}

// 🆕 家長的概況：本週還沒排的天數、採買清單、自製食材
async function showOverview(el, fromISO, toISO, weekStart, todayISO) {
  try {
    const [items, week] = await Promise.all([listItems(fromISO), loadWeekData(fromISO, toISO)]);

    const planned = new Set(week.slots.map(s => s.slot_date));
    const restDays = Array.from({ length: 7 }, (_, i) => toISODate(addDays(weekStart, i)))
      .filter(iso => iso >= todayISO);                       // 只看今天以後，過去的不用排了
    const emptyDays = restDays.filter(iso => !planned.has(iso)).length;
    const left = items.filter(i => i.status === 'todo').length;   // 🔄 14e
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