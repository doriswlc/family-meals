// js/api/notes.js
import { supabase } from '../supabase.js';

export async function listNotes(recipeId) {
  const { data, error } = await supabase
    .from('recipe_notes')
    .select('id, user_id, author_name, household_name, body, created_at, updated_at')
    .eq('recipe_id', recipeId)
    .order('id', { ascending: false });   // 新 → 舊
  if (error) throw error;
  return data;
}

export async function addNote(recipeId, body) {
  const { error } = await supabase.from('recipe_notes').insert({ recipe_id: recipeId, body });
  if (error) throw error;
}

// update／delete 被 RLS 擋下時不會報錯，只會「影響 0 筆」，所以加上 .select() 檢查
export async function updateNote(id, body) {
  const { data, error } = await supabase.from('recipe_notes').update({ body }).eq('id', id).select('id');
  if (error) throw error;
  if (data.length === 0) throw new Error('只能修改自己寫的心得');
}

export async function deleteNote(id) {
  const { data, error } = await supabase.from('recipe_notes').delete().eq('id', id).select('id');
  if (error) throw error;
  if (data.length === 0) throw new Error('只能刪除自己寫的心得');
}