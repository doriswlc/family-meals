// js/api/people.js
import { supabase } from '../supabase.js';

export async function listPeople() {
  const { data, error } = await supabase
    .from('family_people')
    .select('id, display_name, takes_bento, person_food_rules(food, level)')
    .order('sort_order')
    .order('display_name');
  if (error) throw error;
  return data;
}