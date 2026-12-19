// js/constants.js
export const INGREDIENT_CATEGORIES = [
  '蔬菜', '辛香料', '肉類', '海鮮', '蛋豆', '乳製品', '調味料', '乾貨', '免採買', '其他',
];
// 一週從星期幾開始：0 = 週日（配合週日大備餐）、1 = 週一
export const WEEK_STARTS_ON = 0;
// ⚠️ value 要跟資料庫 meal_slots 的 check constraint 一致；陣列順序 = 畫面上的排列順序
export const MEAL_TYPES = [
  { value: 'breakfast', label: '早餐' },
  { value: 'lunch',     label: '午餐' },
  { value: 'bento',     label: '便當' },
  { value: 'dinner',    label: '晚餐' },
  { value: 'snack',     label: '點心' },
];
// 常用的階段名（表單的建議清單；也可以自己打別的）
export const STAGE_NAMES = ['中種', '湯種', '波蘭種', '主麵糰', '內餡', '裝飾', '整型', '醃料', '醬汁', '麵糊', '烹調'];
// 🆕 Step 14：保存方式（顯示順序：冷凍、冷藏、常溫）
export const STORAGE_TYPES = [
  { value: 'freezer', label: '冷凍' },
  { value: 'fridge',  label: '冷藏' },
  { value: 'pantry',  label: '常溫' },
];