// js/shopping.js
import { canonicalName } from './ingredient-names.js';

const INTEGER_UNITS = ['顆', '個', '片', '根', '條', '把', '瓣', '株', '朵', '塊', '盒', '包', '罐', '隻', '粒'];
const WHOLE_UNITS = ['g', '克', 'ml', '毫升', 'cc'];

// 採買量一律「進位」（買得夠）
export function roundUp(q, unit) {
  const x = Math.round(q * 1000) / 1000;      // ① 先消掉浮點數的小誤差
  if (INTEGER_UNITS.includes(unit) || WHOLE_UNITS.includes(unit)) return Math.ceil(x);
  return Math.ceil(x * 10) / 10;               // 大匙、小匙：進位到小數第一位
}

// 這一餐要做幾份：便當看盒數，其他看人數
export function neededServings(slot) {
  return slot.meal_type === 'bento' ? (slot.boxes || slot.personIds.length) : slot.personIds.length;
}

// 一週的餐 → 採買清單
export function buildShoppingList(slots, recipeById) {
  const totals = new Map();   // ② key：「名稱|單位」

  for (const slot of slots) {
    const needed = neededServings(slot);
    if (needed === 0) continue;

    for (const { id } of slot.recipes) {
      const recipe = recipeById.get(id);
      if (!recipe) continue;
      const mult = needed / recipe.servings;            // 份量倍數（Step 6b 算過的同一個公式）

      for (const ing of recipe.recipe_ingredients) {
        if (ing.category === '免採買') continue;         // Step 5c 定下的規則

        const name = canonicalName(ing.name);
        const unit = ing.unit ?? '';
        const key = `${name}|${unit}`;
        const item = totals.get(key) ?? { name, unit, category: ing.category, quantity: null };
        const q = ing.quantity_max ?? ing.quantity;    // 🆕 有區間就用上限（買得夠）
        if (q != null) item.quantity = (item.quantity ?? 0) + q * mult;
        totals.set(key, item);
      }
    }
  }

  return [...totals.values()].map(i => ({
    ...i,
    quantity: i.quantity == null ? null : roundUp(i.quantity, i.unit),   // ③ 加總完才進位
  }));
}