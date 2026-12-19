// js/bento-prep.js
// 便當什麼時候做：每個人有自己「做便當的星期幾」
import { parseISODate, addDays, toISODate } from './dates.js';

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

// 吃的那天往前找（不含當天），最近的一個「做便當的星期幾」
// 例：先生 [0, 3]（週日、週三）→ 週一～三的便當在週日做，週四、五的在週三做
export function prepDateISO(eatISO, prepWeekdays) {
  const eat = parseISODate(eatISO);
  for (let back = 1; back <= 7; back++) {
    const d = addDays(eat, -back);
    if (prepWeekdays.includes(d.getDay())) return toISODate(d);
  }
  return toISODate(addDays(eat, -1));   // 沒設定（理論上不會發生）：當作前一晚
}

// 準備日是 todayISO 的便當，每一餐一筆 { slot, names, extra, boxes }
export function bentoTasks(slots, people, todayISO) {
  const byId = new Map(people.map(p => [p.id, p]));
  const tasks = [];

  for (const slot of slots) {
    if (slot.meal_type !== 'bento') continue;
    const attendees = slot.personIds.map(id => byId.get(id)).filter(Boolean);

    // 每個人各自算準備日：同一天的便當，小孩和先生可能在不同天做
    const names = attendees
      .filter(p => prepDateISO(slot.slot_date, p.bento_prep_weekdays) === todayISO)
      .map(p => p.display_name);

    // 盒數比人數多的部分（家長特別多做的）：算前一晚做
    const extraBoxes = Math.max(0, slot.boxes - attendees.length);
    const extra = prepDateISO(slot.slot_date, EVERY_DAY) === todayISO ? extraBoxes : 0;

    if (names.length + extra > 0) tasks.push({ slot, names, extra, boxes: names.length + extra });
  }
  return tasks.sort((a, b) => a.slot.slot_date.localeCompare(b.slot.slot_date));
}