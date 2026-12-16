// js/recipe-text.js
import { INGREDIENT_CATEGORIES } from './constants.js';

// 一整段文字 → 多道食譜
export function parseRecipeText(text) {
  return text
    .split(/^\s*-{3,}\s*$/m)    // ① 用「單獨一行的 ---」切開
    .map(block => block.trim())
    .filter(Boolean)
    .map(parseBlock);
}

// 一道食譜的文字 → 物件；有問題的地方記在 problems 裡
function parseBlock(block) {
  const recipe = { name: '', servings: 2, courseNames: [], ingredients: [], steps: [], source: '', problems: [] };
  let section = null;   // ② 目前讀到哪一段

  for (const raw of block.split('\n')) {
    const line = raw.trim();
    if (!line) continue;

    const m = line.match(/^(菜名|份量|分類|食材|做法|來源)[：:]\s*(.*)$/);
    if (m) {
      const [, key, value] = m;
      switch (key) {
        case '菜名':
          recipe.name = value;
          break;
        case '份量': {
          const n = parseInt(value, 10);
          if (n > 0) recipe.servings = n;
          else recipe.problems.push(`份量「${value}」不是正整數，先用 2 人份`);
          break;
        }
        case '分類':
          recipe.courseNames = value.split(/[、,，]/).map(s => s.trim()).filter(Boolean);
          break;
        case '來源':
          recipe.source = value === '無' ? '' : value;
          break;
      }
      section = key;
      continue;
    }

    // 不是標題行：依照目前所在的段落決定這一行是什麼
    if (section === '食材') recipe.ingredients.push(parseIngredient(line, recipe.problems));
    else if (section === '做法') recipe.steps.push(line);
  }

  if (!recipe.name) recipe.problems.push('缺少菜名');
  if (recipe.ingredients.length === 0) recipe.problems.push('沒有食材');
  return recipe;
}

// '雞蛋 3 顆｜蛋豆' → { name, quantity, unit, category }
function parseIngredient(line, problems) {
  const [left, right = ''] = line.split(/[｜|]/).map(s => s.trim());

  // ③ 分類不在清單上 → 先放「其他」並提醒，不要讓整道菜匯入失敗
  let category = right;
  if (!INGREDIENT_CATEGORIES.includes(category)) {
    problems.push(`「${left}」的分類「${right || '沒寫'}」不在清單上，先放「其他」`);
    category = '其他';
  }

  let m = left.match(/^(.+?)\s+(\d+(?:\.\d+)?)\s*(\S*)$/);
  if (m) return { name: m[1], quantity: Number(m[2]), unit: m[3], category };

  m = left.match(/^(.+?)\s*(少許|適量)$/);
  if (m) return { name: m[1].trim(), quantity: null, unit: m[2], category };

  problems.push(`看不懂「${left}」的數量，整行當成食材名稱`);
  return { name: left, quantity: null, unit: '', category };
}