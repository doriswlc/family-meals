// js/api/plan.js
import { supabase } from '../supabase.js';

// 一段日期內的所有餐
export async function listSlots(fromISO, toISO) {
  const { data, error } = await supabase
    .from('meal_slots')
    .select(`
      id, slot_date, meal_type, boxes, note,
      meal_slot_recipes(sort_order, recipes(id, name)),
      meal_slot_attendees(person_id)`)
    .gte('slot_date', fromISO)          // 大於等於
    .lte('slot_date', toISO)            // 小於等於
    .order('slot_date')
    .order('created_at');
  if (error) throw error;

  // ① 把資料庫的形狀，整理成畫面好用的形狀
  return data.map(s => ({
    id: s.id,
    slot_date: s.slot_date,
    meal_type: s.meal_type,
    boxes: s.boxes,
    note: s.note,
    recipes: s.meal_slot_recipes
      .sort((a, b) => a.sort_order - b.sort_order)
      .map(x => x.recipes),
    personIds: s.meal_slot_attendees.map(a => a.person_id),
  }));
}

export async function saveSlot({ id = null, date, mealType, boxes, note, recipeIds, personIds }) {
  const { data, error } = await supabase.rpc('save_meal_slot', {
    p_id: id,
    p_date: date,
    p_meal_type: mealType,
    p_boxes: boxes,
    p_note: note,
    p_recipe_ids: recipeIds,
    p_person_ids: personIds,
  });
  if (error) throw error;
  return data;
}

export async function deleteSlot(id) {
  const { error } = await supabase.from('meal_slots').delete().eq('id', id);
  if (error) throw error;
}
