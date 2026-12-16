// js/api/recipes.js
import { supabase } from '../supabase.js';

export async function listRecipes() {
  const { data, error } = await supabase
    .from('recipes')
    .select('id, name, servings, tags, recipe_ingredients(name)')   // 🔄 搜尋要用
    .order('name');
  if (error) throw error;
  return data;
}

export async function getRecipe(id) {
  const { data, error } = await supabase
    .from('recipes')
    .select('id, name, servings, steps, tags, recipe_ingredients(id, name, quantity, unit, category, sort_order)')
    .eq('id', id)
    .order('sort_order', { referencedTable: 'recipe_ingredients' })   // 內嵌的食材依順序排
    .maybeSingle();
  if (error) throw error;
  return data;   // 找不到時是 null
}

export async function saveRecipe({ id = null, name, servings, steps, tags, ingredients }) {
  const { data, error } = await supabase.rpc('save_recipe', {
    p_id: id,
    p_name: name,
    p_servings: servings,
    p_steps: steps,
    p_tags: tags,
    p_ingredients: ingredients,
  });
  if (error) throw error;
  return data;   // RPC 回傳的食譜 id
}

export async function deleteRecipe(id) {
  const { error } = await supabase.from('recipes').delete().eq('id', id);
  if (error) throw error;
}