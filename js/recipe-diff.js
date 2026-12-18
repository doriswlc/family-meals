// js/recipe-diff.js
// 比對兩個版本的快照 → 一行一行的修改說明（純函式，方便測試）
import { fmtQtyRange } from './ui.js';

const qtyText = (i) => i.quantity == null
  ? (i.unit || '少許')
  : `${fmtQtyRange(i.quantity, i.quantity_max)} ${i.unit ?? ''}`.trim();

// 同名食材可能出現好幾次（例如中種和主麵糰都有高筋麵粉）→ 用「名稱#第幾次」當 key
function keyed(ings) {
  const count = {};
  return new Map(ings.map(i => {
    const n = (count[i.name] = (count[i.name] ?? 0) + 1);
    return [`${i.name}#${n}`, i];
  }));
}

export function diffSnapshots(prev, next) {
  const out = [];
  if (prev.name !== next.name) out.push(`菜名「${prev.name}」改成「${next.name}」`);
  if (prev.servings !== next.servings) out.push(`份量由 ${prev.servings} 人份改成 ${next.servings} 人份`);

  const before = keyed(prev.ingredients);
  const after = keyed(next.ingredients);
  let regrouped = 0;                                   // 🆕
  for (const [key, i] of after) {
    const old = before.get(key);
    if (!old) out.push(`新增「${i.name}」${qtyText(i)}`);
    else if (qtyText(old) !== qtyText(i)) out.push(`「${i.name}」由 ${qtyText(old)} 改成 ${qtyText(i)}`);
    else if (old.category !== i.category) out.push(`「${i.name}」的分類由「${old.category}」改成「${i.category}」`);
    if (old && (old.group_name ?? null) !== (i.group_name ?? null)) regrouped++;   // 🆕 舊快照沒有這個 key，?? null 補成 null
  }
  if (regrouped) out.push(`調整了 ${regrouped} 樣食材的分組`);   // 🆕
  for (const [key, old] of before) {
    if (!after.has(key)) out.push(`移除「${old.name}」`);
  }

  if ((prev.steps ?? '') !== (next.steps ?? '')) out.push('修改了做法');
  if ((prev.source_url ?? '') !== (next.source_url ?? '')) out.push('修改了來源網址');
  return out;
}