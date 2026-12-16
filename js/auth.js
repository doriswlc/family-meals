// js/auth.js
import { supabase } from './supabase.js';

// 全 app 共用的「我是誰」狀態，其他檔案 import 進去讀就好
export const state = {
  user: null,        // Supabase 的登入使用者（有 email、id）
  household: null,   // 我家 { id, name, invite_code }
  me: null,          // 我在 family_people 裡的那一筆 { id, display_name }
  role: null,        // 🆕 'owner' 或 'member'
};

export async function loadState() {
  const { data: { session } } = await supabase.auth.getSession();
  state.user = session?.user ?? null;
  state.household = null;
  state.me = null;
  state.role = null;   // 🆕
  if (!state.user) return;

  // 明確查「我」的成員資格，再帶出家庭資料（不只依賴 households 的 RLS）
  const { data: membership, error } = await supabase
    .from('household_members')
    .select('role, households(id, name, invite_code)')
    .eq('user_id', state.user.id)
    .maybeSingle();
  if (error) throw error;
  state.household = membership?.households ?? null;
  state.role = membership?.role ?? null;   // 🆕
  if (!state.household) return;

  const { data: me, error: meError } = await supabase
    .from('family_people')
    .select('id, display_name')
    .eq('user_id', state.user.id)
    .maybeSingle();
  if (meError) throw meError;
  state.me = me;
}

export function signInWithGoogle() {
  return supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: location.origin + location.pathname },  // ② 登入完回到現在這個網站
  });
}

export function signOut() {
  return supabase.auth.signOut();
}