// js/recipe-text.js
import { INGREDIENT_CATEGORIES } from './constants.js';
import { guessCategory } from './ingredient-category.js';

const MAIN_CATEGORIES = ['肉類', '海鮮', '蔬菜'];
// 切法、處理方式的開頭用語（只在分類是「其他」時才判斷，避免「去骨雞腿排」「切達起司」被誤判）
const PREP_WORDS = /^(切|剁|拍扁|剝散|磨泥|瀝乾|打散|擠汁|皮屑|對切|滾刀|手撕|略切|剪半|現磨|依口味|減量)|汁留/;
const NOTE_NAMES = /待確認|筆記|比例|指南|換算/;
const round2 = (x) => Math.round(x * 100) / 100;

// '1/ 2' → '0.5'、'2 又 1/4' → '2.25'
export function normalizeFractions(text) {
  return text
    .replace(/(\d+)\s*又\s*(\d+)\s*\/\s*(\d+)/g, (_, w, a, b) => String(round2(Number(w) + a / b)))
    .replace(/(\d+)\s*\/\s*(\d+)/g, (_, a, b) => String(round2(a / b)));
}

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
  const recipe = { name: '', servings: 2, courseNames: [], ingredients: [], steps: [], source: '', problems: [], warnings: [] };
  let section = null;   // ② 目前讀到哪一段
  let group = null;     // 🆕 目前在哪一個分組（【中種】）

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
    if (section === '食材') {
      const g = line.match(/^【(.+?)】$/);   // 🆕 單獨一行的【組名】
      if (g) {
        group = g[1].trim();
        continue;
      }
      const ing = parseIngredient(line, recipe.problems);
      ing.group_name = group;                // 🆕
      recipe.ingredients.push(ing);
      recipe.warnings.push(...checkIngredient(ing));   // 🆕
    }
    else if (section === '做法') recipe.steps.push(line);
  }

  if (!recipe.name) recipe.problems.push('缺少菜名');
  if (recipe.ingredients.length === 0) recipe.problems.push('沒有食材');
  if (NOTE_NAMES.test(recipe.name)) recipe.warnings.push('菜名看起來是筆記或比例，不是一道菜');

  // 🆕 15a：拍照辨識版的提示詞要求 AI 用「□」標出看不清楚的字、在做法最後寫「待確認：」
  if (block.includes('□')) recipe.warnings.push('有看不清楚的字（□），請對照照片修正');
  const todo = recipe.steps.find(s => /^待確認[：:]/.test(s));
  if (todo) recipe.warnings.push(todo);

  return recipe;
}

// '雞蛋 3 顆｜蛋豆' → { name, quantity, unit, category }
function parseIngredient(line, problems) {
  const [rawLeft, right = ''] = line.split(/[｜|]/).map(s => s.trim());
  const left = normalizeFractions(rawLeft);   // 🆕

  // ③ 分類不在清單上 → 先放「其他」並提醒，不要讓整道菜匯入失敗
  let category = right;
  if (!INGREDIENT_CATEGORIES.includes(category)) {
    problems.push(`「${left}」的分類「${right || '沒寫'}」不在清單上，先放「其他」`);
    category = '其他';
  }

  // 數量後面可以接「～2」「~2」「-2」當上限：'鹽 1～2 小匙'
  let m = left.match(/^(.+?)\s+(\d+(?:\.\d+)?)(?:\s*[～~－-]\s*(\d+(?:\.\d+)?))?\s*(\S*)$/);
  if (m) return {
    name: m[1],
    quantity: Number(m[2]),
    quantity_max: m[3] ? Number(m[3]) : null,
    unit: m[4],
    category,
  };

  m = left.match(/^(.+?)\s*(少許|適量|全部)$/);   // 🔄 「全部」＝前面階段的成品整份用掉
  if (m) return { name: m[1].trim(), quantity: null, quantity_max: null, unit: m[2], category };

  problems.push(`看不懂「${left}」的數量，整行當成食材名稱`);
  return { name: left, quantity: null, quantity_max: null, unit: '', category };
}

// 一樣食材的內容檢查：回傳提醒文字的陣列（沒問題就是空陣列）
export function checkIngredient(ing) {
  const label = `「${ing.name}」`;

  if (ing.category === '其他' && PREP_WORDS.test(ing.name)) {
    return [`${label}看起來是切法或處理方式，不是食材（應該寫進做法）`];   // 這種就不用再檢查其他項目了
  }

  const w = [];
  if (/\s/.test(ing.name)) {
    w.push(`${label}名稱裡有空格，可能黏了分組標題（例如「醃料 醬油」）`);
  }
  if (ing.quantity_max != null && ing.quantity_max <= ing.quantity) {
    w.push(`${label}的區間「${ing.quantity}～${ing.quantity_max}」寫反了，存檔會失敗`);
  }
  if (['%', '份'].includes(ing.unit)) {
    w.push(`${label}的單位是「${ing.unit}」，採買清單算不出要買多少`);
  }
  if (ing.quantity === null && MAIN_CATEGORIES.includes(ing.category)) {
    w.push(`${label}是主要食材，但沒有數量`);
  }
  const guess = guessCategory(ing.name);
  if (ing.category === '肉類' && guess !== '肉類') {
    w.push(`${label}標成肉類，猜測應該是「${guess}」`);
  }
  return w;
}