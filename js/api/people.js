// js/api/people.js
import { supabase } from '../supabase.js';

export async function listPeople() {
  const { data, error } = await supabase
    .from('family_people')
    .select('id, display_name, takes_bento, person_food_rules(food, level), person_meal_absences(weekday, meal_type)')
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