// js/presence.js
// 某人某天某餐「預設」在不在家吃（還沒排菜時用）
// 優先順序：便當只算要帶便當的人 → 指定日期的登記 → 每週固定規則（Step 6c）
import { parseISODate } from './dates.js';

export function isPresent(person, dateISO, mealType, overrides = []) {
  if (mealType === 'bento' && !person.takes_bento) return false;

  const o = overrides.find(x =>
    x.person_id === person.id && x.meal_date === dateISO && x.meal_type === mealType);
  if (o) return o.present;

  const weekday = parseISODate(dateISO).getDay();
  return !person.person_meal_absences.some(a => a.weekday === weekday && a.meal_type === mealType);
}