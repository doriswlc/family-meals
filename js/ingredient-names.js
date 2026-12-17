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