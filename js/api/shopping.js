// js/api/shopping.js
import { supabase } from '../supabase.js';
import { state } from '../auth.js';

export async function listItems(weekStartISO) {
  const { data, error } = await supabase
    .from('shopping_items')
    .select('id, name, quantity, unit, category, source, status, stocked')
    .eq('week_start', weekStartISO)
    .order('name');
  if (error) throw error;
  return data;
}

export async function replacePlanItems(weekStartISO, items) {
  const { data, error } = await supabase.rpc('replace_plan_items', {
    p_week_start: weekStartISO,
    p_items: items,
  });
  if (error) throw error;
  return data;   // 產生了幾項
}

export async function addItem(weekStartISO, { name, quantity, unit, category }) {
  const { error } = await supabase.from('shopping_items').insert({
    household_id: state.household.id,
    week_start: weekStartISO,
    name, quantity, unit, category,
    source: 'manual',
  });
  if (error) throw error;
}

// 🔄 14e：買了／還要買／家裡有，三種狀態用同一個函式；買了才記是誰買的
export async function setStatus(id, status) {
  const { error } = await supabase
    .from('shopping_items')
    .update({ status, checked_by: status === 'bought' ? state.user.id : null })
    .eq('id', id);
  if (error) throw error;
}

export async function deleteItem(id) {
  const { error } = await supabase.from('shopping_items').delete().eq('id', id);
  if (error) throw error;
}

// 訂閱這一週的變動；回傳「取消訂閱」的函式
export function subscribeItems(weekStartISO, onChange) {
  const channel = supabase
    .channel(`shopping-${weekStartISO}`)
    .on('postgres_changes',
      { event: '*', schema: 'public', table: 'shopping_items', filter: `week_start=eq.${weekStartISO}` },
      onChange)
    .subscribe();
  return () => supabase.removeChannel(channel);
}