// js/api/recipes.js
import { supabase } from '../supabase.js';

export async function listRecipes() {
  const { data, error } = await supabase
    .from('recipes')
    .select('id, name, servings, recipe_courses(id, name), recipe_ingredients(name, quantity, quantity_max, unit, category)')
    .order('name');
  if (error) throw error;
  return data;
}

export async function getRecipe(id) {
  const { data, error } = await supabase
    .from('recipes')
    .select('id, name, servings, steps, source_url, recipe_courses(id, name, sort_order), recipe_ingredients(id, name, quantity, quantity_max, unit, category, sort_order)')
    .eq('id', id)
    .order('sort_order', { referencedTable: 'recipe_ingredients' })
    .order('sort_order', { referencedTable: 'recipe_courses' })
    .maybeSingle();
  if (error) throw error;
  return data;   // 找不到時是 null
}

export async function saveRecipe({ id = null, name, servings, steps, sourceUrl = null, courseIds, ingredients }) {
  const { data, error } = await supabase.rpc('save_recipe', {
    p_id: id,
    p_name: name,
    p_servings: servings,
    p_steps: steps,
    p_source_url: sourceUrl,
    p_course_ids: courseIds,
    p_ingredients: ingredients,
  });
  if (error) throw error;
  return data;   // RPC 回傳的食譜 id
}

export async function deleteRecipe(id) {
  const { error } = await supabase.from('recipes').delete().eq('id', id);
  if (error) throw error;
}