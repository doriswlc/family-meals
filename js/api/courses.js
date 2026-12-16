// js/api/courses.js
import { supabase } from '../supabase.js';
import { state } from '../auth.js';

export async function listCourses() {
  const { data, error } = await supabase
    .from('recipe_courses')
    .select('id, name, sort_order, recipe_course_links(count)')   // ① 順便算出幾道食譜在用
    .order('sort_order')
    .order('name');
  if (error) throw error;
  return data.map(c => ({
    id: c.id,
    name: c.name,
    sort_order: c.sort_order,
    recipeCount: c.recipe_course_links[0]?.count ?? 0,
  }));
}

export async function addCourse(name, sortOrder) {
  const { error } = await supabase
    .from('recipe_courses')
    .insert({ household_id: state.household.id, name, sort_order: sortOrder });
  if (error) throw friendly(error);
}

export async function renameCourse(id, name) {
  const { error } = await supabase.from('recipe_courses').update({ name }).eq('id', id);
  if (error) throw friendly(error);
}

export async function setCourseOrder(id, sortOrder) {
  const { error } = await supabase.from('recipe_courses').update({ sort_order: sortOrder }).eq('id', id);
  if (error) throw friendly(error);
}

export async function deleteCourse(id) {
  const { error } = await supabase.from('recipe_courses').delete().eq('id', id);
  if (error) throw friendly(error);
}

// ② 把資料庫的錯誤代碼，翻成看得懂的話
function friendly(error) {
  if (error.code === '23505') return new Error('已經有同名的分類了');
  return error;
}