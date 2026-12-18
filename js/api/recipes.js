// js/api/recipes.js
import { supabase } from '../supabase.js';
import { state } from '../auth.js';

// 🆕 加上兩個旗標：mine＝自己家建立的、inLibrary＝別家的公版、已加入我的食譜庫
function withFlags(r) {
  return { ...r, mine: r.household_id === state.household.id, inLibrary: r.recipe_library.length > 0 };
}

export async function listRecipes() {
  const { data, error } = await supabase
    .from('recipes')
    .select('id, name, servings, household_id, is_public, recipe_library(recipe_id), recipe_courses(id, name), recipe_ingredients!recipe_ingredients_recipe_id_fkey(name, quantity, quantity_max, unit, category, sub_recipe_id)')
    .order('name');
  if (error) throw error;
  // RLS 會回傳「自己家的＋所有公開的」；別家的公版要加入之後才算我的
  return data.map(withFlags).filter(r => r.mine || r.inLibrary);
}

export async function getRecipe(id) {
  const { data, error } = await supabase
    .from('recipes')
    .select('id, name, servings, steps, source_url, household_id, is_public, recipe_library(recipe_id), recipe_courses(id, name, sort_order), recipe_ingredients!recipe_ingredients_recipe_id_fkey(id, name, quantity, quantity_max, unit, category, group_name, sub_recipe_id, sort_order)')
    .eq('id', id)
    .order('sort_order', { referencedTable: 'recipe_ingredients' })
    .order('sort_order', { referencedTable: 'recipe_courses' })
    .maybeSingle();
  if (error) throw error;
  return data && withFlags(data);   // 找不到時是 null
}

export async function saveRecipe({ id = null, name, servings, steps, sourceUrl = null, courseIds, ingredients, note = null }) {
  const { data, error } = await supabase.rpc('save_recipe', {
    p_id: id,
    p_name: name,
    p_servings: servings,
    p_steps: steps,
    p_source_url: sourceUrl,
    p_course_ids: courseIds,
    p_ingredients: ingredients,
    p_note: note,
  });
  if (error) throw error;
  return data;   // RPC 回傳的食譜 id
}

export async function deleteRecipe(id) {
  // 🔄 加上 .select()：被 RLS 擋下時不會報錯，只會「刪了 0 筆」，要自己檢查
  const { data, error } = await supabase.from('recipes').delete().eq('id', id).select('id');
  if (error) throw error;
  if (data.length === 0) throw new Error('沒有刪除：公開的食譜不能刪除');
}

// ── 🆕 公版 ──
export async function listPublicRecipes() {
  const { data, error } = await supabase.rpc('list_public_recipes');
  if (error) throw error;
  return data;
}

export async function setRecipePublic(id, isPublic) {
  const { error } = await supabase.rpc('set_recipe_public', { p_id: id, p_public: isPublic });
  if (error) throw error;
}

export async function addToLibrary(id) {
  const { error } = await supabase.from('recipe_library').insert({ recipe_id: id });   // household_id 由資料庫預設值填
  if (error) throw error;
}

export async function removeFromLibrary(id) {
  const { error } = await supabase.rpc('remove_from_library', { p_recipe_id: id });
  if (error) throw error;
}

export async function setRecipeCourses(id, courseIds) {
  const { error } = await supabase.rpc('set_recipe_courses', { p_recipe_id: id, p_course_ids: courseIds });
  if (error) throw error;
}

export async function listRevisions(recipeId) {
  const { data, error } = await supabase
    .from('recipe_revisions')
    .select('id, revised_at, editor_name, household_name, note, snapshot')
    .eq('recipe_id', recipeId)
    .order('id', { ascending: false });   // 新 → 舊
  if (error) throw error;
  return data;
}

// 這幾道菜最近被「別家」改過的紀錄（新 → 舊）
export async function listRecentChangesByOthers(recipeIds, sinceISO) {
  if (recipeIds.length === 0) return [];
  const { data, error } = await supabase
    .from('recipe_revisions')
    .select('recipe_id, revised_at, editor_name, household_name, recipes(name)')
    .in('recipe_id', recipeIds)
    .gte('revised_at', sinceISO)
    .neq('household_id', state.household.id)   // 也會排除 household_id 是 null 的「開始記錄前的版本」
    .order('id', { ascending: false });
  if (error) throw error;
  return data;
}