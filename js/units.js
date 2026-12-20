// js/units.js
// 單位換算：規則是「某食材 1 個 unit ≈ factor 個 base_unit」，只做一段（不會 包→片→克）
import { canonicalName } from './ingredient-names.js';

// 換算一個數量；換不過去回傳 undefined（代表「比不出來」，不是 0）
export function convert(qty, from, to, name, rules) {
  if (qty == null) return undefined;
  from = from ?? '';
  to = to ?? '';
  if (from === to) return qty;                          // 同單位：不用換

  const n = canonicalName(name);
  for (const r of rules) {
    if (canonicalName(r.name) !== n) continue;
    if (r.unit === from && r.base_unit === to) return qty * r.factor;   // 包 → 片：乘
    if (r.unit === to && r.base_unit === from) return qty / r.factor;   // 片 → 包：除
  }
  return undefined;
}

// 好幾個不同單位的數量，全部換成 to 再加總；有任何一項換不過去，就回傳 undefined
// list：[{ quantity, unit }]
export function sumIn(list, to, name, rules) {
  let total = 0;
  for (const x of list) {
    const v = convert(x.quantity, x.unit, to, name, rules);
    if (v === undefined) return undefined;
    total += v;
  }
  return total;
}