// js/api/inventory.js
import { supabase } from '../supabase.js';

// 舊的在前面（先用舊的）
export async function listInventory() {
  const { data, error } = await supabase
    .from('inventory_items')
    .select('id, name, quantity, unit, storage, added_at, thawed_on')
    .order('added_at')
    .order('name');
  if (error) throw error;
  return data;
}

// id 是 null＝新增，有值＝修改
export async function saveInventoryItem({ id, name, quantity, unit, storage, added_at }) {
  const row = { name, quantity, unit, storage, added_at };
  const query = id
    ? supabase.from('inventory_items').update(row).eq('id', id).select('id')
    : supabase.from('inventory_items').insert(row).select('id');
  const { data, error } = await query;
  if (error) throw error;
  if (data.length === 0) throw new Error('找不到這一項，可能已經被家人刪掉了');
}

// 「用完了」＝刪除
export async function deleteInventoryItem(id) {
  const { data, error } = await supabase.from('inventory_items').delete().eq('id', id).select('id');
  if (error) throw error;
  if (data.length === 0) throw new Error('找不到這一項，可能已經被家人刪掉了');
}

// 🆕 14b：每種東西上次怎麼放 → Map（名稱 → 'freezer'／'fridge'／'pantry'／'none'）
export async function listStoragePrefs() {
  const { data, error } = await supabase.from('storage_prefs').select('name, storage');
  if (error) throw error;
  return new Map(data.map(p => [p.name, p.storage]));
}

// 🆕 14b：整理入庫，回傳放進庫存幾項
export async function stockItems(rows) {
  const { data, error } = await supabase.rpc('stock_items', { p_items: rows });
  if (error) throw error;
  return data;
}

// 🆕 14d：移動保存方式；quantity 是 null＝整筆移
export async function moveInventory(id, quantity, storage) {
  const { error } = await supabase.rpc('move_inventory', {
    p_id: id,
    p_quantity: quantity,
    p_storage: storage,
  });
  if (error) throw error;
}

// 🆕 14d-2：先移最舊的，不夠再移下一筆；回傳實際移了多少
export async function moveInventoryFifo(ids, quantity, storage) {
  const { data, error } = await supabase.rpc('move_inventory_fifo', {
    p_ids: ids,
    p_quantity: quantity,
    p_storage: storage,
  });
  if (error) throw error;
  return data;
}

// 🆕 15b：單位換算
export async function listConversions() {
  const { data, error } = await supabase
    .from('unit_conversions')
    .select('name, unit, base_unit, factor')
    .order('name');
  if (error) throw error;
  return data;
}

// 同一個食材＋兩個單位，再存一次就是修改
export async function saveConversion({ name, unit, base_unit, factor }) {
  const { error } = await supabase.from('unit_conversions').upsert({ name, unit, base_unit, factor });
  if (error) throw error;
}

export async function deleteConversion({ name, unit, base_unit }) {
  const { error } = await supabase.from('unit_conversions').delete().match({ name, unit, base_unit });
  if (error) throw error;
}