// js/dates.js
import { WEEK_STARTS_ON } from './constants.js';

// Date → '2026-12-16'（用「本地」的年月日，不用 toISOString）
export function toISODate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');   // 月份從 0 開始算，要 +1
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// '2026-12-16' → 本地時間 12/16 的午夜；格式不對就回傳 null
export function parseISODate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s ?? '');
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function addDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);   // 跨月、跨年都會自動處理
  return x;
}

// 這一週的第一天（預設週日）
export function startOfWeek(d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() - WEEK_STARTS_ON + 7) % 7));
  return x;
}

export const WEEKDAY = ['日', '一', '二', '三', '四', '五', '六'];

// 畫面上星期的排列順序：從 WEEK_STARTS_ON 開始，例如 [0, 1, 2, 3, 4, 5, 6]
export function weekdayOrder() {
  return Array.from({ length: 7 }, (_, i) => (WEEK_STARTS_ON + i) % 7);
}

// → '12/16（三）'
export function formatDay(d) {
  return `${d.getMonth() + 1}/${d.getDate()}（${WEEKDAY[d.getDay()]}）`;
}