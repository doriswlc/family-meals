// js/ingredient-groups.js

// 連續同一組的食材合成一塊（表單用）：[{ group: '中種', items: [...] }, …]，沒分組的 group 是 null
export function groupBlocks(ings) {
  const blocks = [];
  for (const ing of ings) {
    const g = ing.group_name ?? null;
    const last = blocks.at(-1);
    if (last && last.group === g) last.items.push(ing);
    else blocks.push({ group: g, items: [ing] });
  }
  return blocks;
}

// 🆕 食材＋做法 → 階段（詳細頁用）：[{ title: '中種', ingredients: [...], steps: [...] }, …]
// 做法裡單獨一行的【階段名】是大標題；食材的 group_name 跟階段名一樣的，放在同一個階段
// 沒有階段的食材和步驟放在 title 是 null 的那一塊（一定在最前面）
export function buildStages(ings, stepsText) {
  const stages = [];
  const byTitle = new Map();
  const stage = (title) => {                 // 找這個階段，沒有就建一個（建立的順序＝顯示的順序）
    if (!byTitle.has(title)) {
      const s = { title, ingredients: [], steps: [] };
      byTitle.set(title, s);
      stages.push(s);
    }
    return byTitle.get(title);
  };

  stage(null);                               // 沒有階段的放最前面
  let current = null;
  for (const raw of (stepsText ?? '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^【(.+?)】$/);
    if (m) {
      current = m[1].trim();
      stage(current);
      continue;
    }
    stage(current).steps.push(line);
  }
  for (const ing of ings) stage(ing.group_name ?? null).ingredients.push(ing);

  // 「沒有階段」那一塊如果是空的就拿掉
  return stages.filter(s => s.title !== null || s.ingredients.length || s.steps.length);
}

// 🆕 階段 → 存檔格式（buildStages 的反方向）
// 階段名填進每樣食材的 group_name；做法組成「【階段名】＋步驟」的文字
export function joinStages(stages) {
  const ingredients = [];
  const lines = [];
  for (const s of stages) {
    const title = s.title || null;               // '' 也當成沒有階段
    for (const ing of s.ingredients) ingredients.push({ ...ing, group_name: title });
    if (title) lines.push(`【${title}】`);
    lines.push(...s.steps);
  }
  return { ingredients, steps: lines.join('\n') || null };
}