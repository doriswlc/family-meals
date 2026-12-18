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
// 🆕 extraIds：要一起採買的自製食材（各做一份）
export function buildShoppingList(slots, recipeById, extraIds = []) {
  const totals = new Map();   // ② key：「名稱|單位」

  // 🆕 把一道食譜的材料乘上倍數，加進 totals（原本迴圈最裡面那段，抽出來共用）
  const addRecipe = (recipe, mult) => {
    for (const ing of recipe.recipe_ingredients) {
      if (ing.category === '免採買') continue;         // Step 5c 定下的規則

      const name = canonicalName(ing.name);
      const unit = ing.unit ?? '';
      const key = `${name}|${unit}`;
      const item = totals.get(key) ?? { name, unit, category: ing.category, quantity: null };
      const q = ing.quantity_max ?? ing.quantity;      // 有區間就用上限（買得夠）
      if (q != null) item.quantity = (item.quantity ?? 0) + q * mult;
      totals.set(key, item);
    }
  };

  for (const slot of slots) {
    const needed = neededServings(slot);
    if (needed === 0) continue;

    for (const { id } of slot.recipes) {
      const recipe = recipeById.get(id);
      if (recipe) addRecipe(recipe, needed / recipe.servings);   // 份量倍數（Step 6b 的公式）
    }
  }

  for (const id of extraIds) {                         // 🆕 自製食材：倍數 1＝做一份（你選的 1.A）
    const recipe = recipeById.get(id);
    if (recipe) addRecipe(recipe, 1);
  }

  return [...totals.values()].map(i => ({
    ...i,
    quantity: i.quantity == null ? null : roundUp(i.quantity, i.unit),   // ③ 加總完才進位
  }));
}
// 🆕 本週用到哪些自製食材，各自怎麼處理
// menuIds：本週菜單的食譜 id
// decide(id)：true＝加入採買清單、false＝不需要列入、undefined＝還沒決定
// 回傳 [{ id, name, usedBy: Set(哪幾道菜用到), add }]
export function collectSubs(menuIds, recipeById, decide) {
  const menu = new Set(menuIds);
  const found = new Map();
  const queue = menuIds.map(id => recipeById.get(id)).filter(Boolean);

  while (queue.length > 0) {
    const recipe = queue.shift();
    for (const ing of recipe.recipe_ingredients) {
      const id = ing.sub_recipe_id;
      if (!id || menu.has(id)) continue;             // 不是自製食材，或已經排進菜單：不用提醒

      let sub = found.get(id);
      if (!sub) {                                    // 第一次遇到
        const r = recipeById.get(id);
        sub = { id, name: r?.name ?? ing.name, usedBy: new Set(), add: decide(id) };
        found.set(id, sub);
        if (sub.add === true && r) queue.push(r);    // 要做它 → 它用到的自製食材也要檢查
      }
      sub.usedBy.add(recipe.name);
    }
  }
  return [...found.values()];
}