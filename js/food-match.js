// js/food-match.js

// 「這些也算」：家人設定 A，食材寫的是 B，也要算進去
const ALIASES = {
  '牛肉':   ['牛腱', '牛肋', '牛排', '肥牛', '牛肚', '牛絞肉'],
  '雞肉':   ['雞腿', '雞胸', '雞翅', '雞絞肉', '雞柳'],
  '香菜':   ['芫荽'],
  '紅蘿蔔': ['胡蘿蔔'],
  '芹菜':   ['西芹'],
};

// 「這個詞不算」：食材名稱裡雖然有這個字，但其實是別的東西
const NOT_THIS = {
  '蔥': ['洋蔥'],
  '牛': ['牛蒡', '牛奶', '蝸牛'],
  '雞': ['雞蛋', '雞精'],
};

// 這樣食材，算不算是家人設定的這種食物？
export function ingredientMatchesFood(ingredientName, food) {
  // ① 先把「不算」的詞從食材名稱裡拿掉
  let name = ingredientName;
  for (const word of NOT_THIS[food] ?? []) name = name.replaceAll(word, '');

  // ② 再看剩下的名稱，有沒有包含這種食物或它的別名
  const terms = [food, ...(ALIASES[food] ?? [])];
  return terms.some(t => name.includes(t));
}

// 一餐的提醒：只看「這一餐有出席」的人
export function findConflicts(recipes, attendees) {
  const result = [];
  for (const person of attendees) {
    for (const rule of person.person_food_rules ?? []) {
      if (rule.level === 'like') continue;                   // 喜歡的不用提醒
      const hit = recipes.filter(r =>
        r.recipe_ingredients.some(i => ingredientMatchesFood(i.name, rule.food)));
      if (hit.length) {
        result.push({ person: person.display_name, food: rule.food, level: rule.level, recipes: hit.map(r => r.name) });
      }
    }
  }
  // 「不吃」比「不喜歡」嚴重，排前面
  return result.sort((a, b) => (a.level === 'avoid' ? 0 : 1) - (b.level === 'avoid' ? 0 : 1));
}

// 給畫面用的一行文字
export function conflictText(c) {
  return c.level === 'avoid'
    ? `⚠️ ${c.person}不吃「${c.food}」：${c.recipes.join('、')}`
    : `💬 ${c.person}不喜歡「${c.food}」：${c.recipes.join('、')}（減量）`;
}