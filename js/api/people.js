// js/api/people.js
import { supabase } from '../supabase.js';

export async function listPeople() {
  const { data, error } = await supabase
    .from('family_people')
    .select('id, display_name, takes_bento, bento_prep_weekdays, person_food_rules(food, level), person_meal_absences(weekday, meal_type)')
    .order('sort_order')
    .order('display_name');
  if (error) throw error;
  return data;
}

// present = true：在家吃（刪掉例外）；false：不在家（新增例外）
export async function setMealPresence(personId, weekday, mealType, present) {
  const row = { person_id: personId, weekday, meal_type: mealType };
  const query = present
    ? supabase.from('person_meal_absences').delete().match(row)
    : supabase.from('person_meal_absences').insert(row);
  const { error } = await query;
  if (error) throw error;
}

// 🆕 一段日期內的指定日期登記
export async function listOverrides(fromISO, toISO) {
  const { data, error } = await supabase
    .from('person_meal_overrides')
    .select('person_id, meal_date, meal_type, present')
    .gte('meal_date', fromISO)
    .lte('meal_date', toISO);
  if (error) throw error;
  return data;
}

// 🆕 登記某天某餐在不在家；已經排好的餐，出席者會跟著改
export async function setPresenceOnDate(personId, dateISO, mealType, present) {
  const { error } = await supabase.rpc('set_meal_presence_on_date', {
    p_person_id: personId,
    p_date: dateISO,
    p_meal_type: mealType,
    p_present: present,
  });
  if (error) throw error;
}