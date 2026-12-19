// js/week-data.js
// 一週的菜單、食譜、自製食材的決定（採買頁、首頁共用）
import { listSlots } from './api/plan.js';
import { listRecipes, getRecipe } from './api/recipes.js';
import { listSubDecisions } from './api/sub-choices.js';
import { collectSubs } from './shopping.js';

export async function loadWeekData(fromISO, toISO) {
  const [slots, recipes, decisions] = await Promise.all([
    listSlots(fromISO, toISO), listRecipes(), listSubDecisions(fromISO)]);
  const recipeById = new Map(recipes.map(r => [r.id, r]));
  const menuIds = [...new Set(slots.flatMap(s => s.recipes.map(r => r.id)))];
  const decide = (id) => decisions.week.get(id) ?? decisions.remembered.get(id);   // 這週的優先

  // 要加入的自製食材如果不在我的食譜庫（例如公版用到、別家的自製食材），補讀它的材料再算一次
  const tried = new Set();
  let subs = collectSubs(menuIds, recipeById, decide);
  for (;;) {
    const missing = subs.filter(s => s.add === true && !recipeById.has(s.id) && !tried.has(s.id));
    if (missing.length === 0) break;
    for (const s of missing) {
      tried.add(s.id);
      try { recipeById.set(s.id, await getRecipe(s.id)); } catch { /* 讀不到就略過 */ }
    }
    subs = collectSubs(menuIds, recipeById, decide);
  }
  return { slots, recipeById, subs, decisions };
}