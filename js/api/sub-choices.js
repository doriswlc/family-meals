// js/api/sub-choices.js
import { supabase } from '../supabase.js';

// 這一週的選擇＋記住的選擇，各整理成 Map（recipe_id → true／false）
export async function listSubDecisions(weekISO) {
  const [week, prefs] = await Promise.all([
    supabase.from('shopping_sub_choices').select('recipe_id, add_to_list').eq('week_start', weekISO),
    supabase.from('sub_recipe_prefs').select('recipe_id, add_to_list'),
  ]);
  if (week.error) throw week.error;
  if (prefs.error) throw prefs.error;
  const toMap = (rows) => new Map(rows.map(r => [r.recipe_id, r.add_to_list]));
  return { week: toMap(week.data), remembered: toMap(prefs.data) };
}

// 做選擇：勾了「記住」就存到 sub_recipe_prefs，沒勾就只存這一週
export async function saveSubChoice(weekISO, recipeId, add, remember) {
  const { error } = remember
    ? await supabase.from('sub_recipe_prefs')
        .upsert({ recipe_id: recipeId, add_to_list: add })
    : await supabase.from('shopping_sub_choices')
        .upsert({ week_start: weekISO, recipe_id: recipeId, add_to_list: add });
  if (error) throw error;
}

// 「修改」：兩張表都刪掉，下次就會重新問
export async function clearSubChoice(weekISO, recipeId) {
  const [week, prefs] = await Promise.all([
    supabase.from('shopping_sub_choices').delete().eq('week_start', weekISO).eq('recipe_id', recipeId),
    supabase.from('sub_recipe_prefs').delete().eq('recipe_id', recipeId),
  ]);
  if (week.error) throw week.error;
  if (prefs.error) throw prefs.error;
}