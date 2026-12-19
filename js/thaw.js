// js/thaw.js
// 解凍提醒：準備日的前一天，把冷凍庫裡有、菜單要用的食材移到冷藏
import { prepDateISO } from './bento-prep.js';
import { canonicalName } from './ingredient-names.js';
import { neededServings, roundUp } from './shopping.js';
import { parseISODate, addDays, toISODate } from './dates.js';

const dayBefore = (iso) => toISODate(addDays(parseISODate(iso), -1));

// 這一餐今天要不要解凍
// 回傳 null＝今天不用；[]＝整餐要（一般的餐）；['先生']＝便當裡這幾個人的份要
function whoThawsToday(slot, byId, todayISO) {
  if (slot.meal_type !== 'bento') {
    return dayBefore(slot.slot_date) === todayISO ? [] : null;   // 一般的餐：吃的那天準備
  }
  const who = slot.personIds
    .map(id => byId.get(id))
    .filter(p => p && dayBefore(prepDateISO(slot.slot_date, p.bento_prep_weekdays)) === todayISO)
    .map(p => p.display_name);
  return who.length ? who : null;
}

// 🆕 這次要解凍的份數：一般的餐跟採買清單一樣；便當只算今天要解凍的那幾個人（一人一盒）
const servingsFor = (slot, who) => (slot.meal_type === 'bento' ? who.length : neededServings(slot));

// 🔄 今天要解凍的食材，依食材分組
// stock：整個庫存（不只冷凍，因為要看今天移出來了沒）
// 回傳 [{ name, uses, need: [{ unit, quantity }], frozen: [冷凍的列], moved: [今天移出的列] }]
export function thawList(slots, people, recipeById, stock, todayISO) {
  const byId = new Map(people.map(p => [p.id, p]));
  const sameName = (name) => (i) => canonicalName(i.name) === name;
  const freezer = stock.filter(i => i.storage === 'freezer');
  const movedToday = stock.filter(i => i.storage !== 'freezer' && i.thawed_on === todayISO);
  const result = new Map();

  for (const slot of slots) {
    const who = whoThawsToday(slot, byId, todayISO);
    if (!who) continue;

    for (const { id } of slot.recipes) {
      const recipe = recipeById.get(id);
      if (!recipe) continue;
      const mult = servingsFor(slot, who) / recipe.servings;   // 份量倍數（6b 的公式）

      for (const ing of recipe.recipe_ingredients) {
        const name = canonicalName(ing.name);
        let t = result.get(name);
        if (!t) {
          const frozen = freezer.filter(sameName(name));
          const moved = movedToday.filter(sameName(name));
          if (frozen.length === 0 && moved.length === 0) continue;   // 冷凍沒有、今天也沒移過：不用提醒
          t = { name, uses: [], need: new Map(), frozen, moved };
          result.set(name, t);
        }
        t.uses.push({ slot, recipeName: recipe.name, who });

        const q = ing.quantity_max ?? ing.quantity;    // 跟採買清單一樣：有區間用上限
        if (q != null) {
          const unit = ing.unit ?? '';
          t.need.set(unit, (t.need.get(unit) ?? 0) + q * mult);   // 不同單位分開加
        }
      }
    }
  }

  return [...result.values()]
    .map(t => ({ ...t, need: [...t.need].map(([unit, q]) => ({ unit, quantity: roundUp(q, unit) })) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant'));
}