// js/thaw.js
// 解凍提醒：準備日的前一天，把冷凍庫裡有、菜單要用的食材移到冷藏
import { prepDateISO } from './bento-prep.js';
import { canonicalName } from './ingredient-names.js';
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

// 今天要解凍的食材，依食材分組：[{ name, uses: [{ slot, recipeName, who }] }]
export function thawList(slots, people, recipeById, freezerItems, todayISO) {
  const frozen = new Set(freezerItems.map(i => canonicalName(i.name)));
  const byId = new Map(people.map(p => [p.id, p]));
  const result = new Map();

  for (const slot of slots) {
    const who = whoThawsToday(slot, byId, todayISO);
    if (!who) continue;

    for (const { id } of slot.recipes) {
      const recipe = recipeById.get(id);
      if (!recipe) continue;
      for (const ing of recipe.recipe_ingredients) {
        const name = canonicalName(ing.name);
        if (!frozen.has(name)) continue;                 // 冷凍庫裡沒有：不用提醒
        if (!result.has(name)) result.set(name, { name, uses: [] });
        result.get(name).uses.push({ slot, recipeName: recipe.name, who });
      }
    }
  }
  return [...result.values()].sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant'));
}