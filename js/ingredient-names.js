// js/ingredient-names.js
// 主名稱 → 別名。採買清單會把別名換成主名稱，再合併
const CANONICAL = {
  '蔥':     ['蔥花', '蔥段', '青蔥', '蔥白', '蔥綠'],
  '薑':     ['薑片', '薑末', '薑絲', '老薑', '嫩薑'],
  '蒜頭':   ['蒜', '蒜末', '蒜片', '蒜瓣'],
  '雞蛋':   ['蛋'],
  '香菜':   ['芫荽'],
  '紅蘿蔔': ['胡蘿蔔'],
};

// 反過來建一張「別名 → 主名稱」的查詢表，查起來比較快
const LOOKUP = new Map(
  Object.entries(CANONICAL).flatMap(([main, aliases]) => aliases.map(a => [a, main]))
);

export function canonicalName(name) {
  const n = name.trim();
  return LOOKUP.get(n) ?? n;   // 有對應就換成主名稱，沒有就原樣
}
// 🆕 所有食譜用過的食材 → 建議清單：[{ name, category, unit }]
// 用過越多次的越前面；同一個名稱用過不同分類／單位時，取最常用的那個
export function ingredientSuggestions(recipes) {
  const stats = new Map();                              // 名稱 → { count, cats, units }
  const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);

  for (const r of recipes) {
    for (const i of r.recipe_ingredients) {
      if (!stats.has(i.name)) stats.set(i.name, { count: 0, cats: new Map(), units: new Map() });
      const s = stats.get(i.name);
      s.count++;
      bump(s.cats, i.category);
      if (i.unit) bump(s.units, i.unit);
    }
  }

  const top = (map) => [...map].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;   // 次數最多的那個 key
  return [...stats]
    .sort((a, b) => b[1].count - a[1].count)
    .map(([name, s]) => ({ name, category: top(s.cats), unit: top(s.units) }));
}