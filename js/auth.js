// js/auth.js
import { supabase } from './supabase.js';
import { readJSON, writeJSON, clearPrefix } from './storage.js';   // 🆕

const CACHE_KEY = 'family-meals:state';                              // 🆕

// 全 app 共用的「我是誰」狀態，其他檔案 import 進去讀就好
export const state = {
  user: null,        // Supabase 的登入使用者（有 email、id）
  household: null,   // 我家 { id, name, invite_code }
  me: null,          // 我在 family_people 裡的那一筆 { id, display_name }
  role: null,        // 'owner' 或 'member'
  offline: false,    // 🆕 這次是不是用離線快取
};

export async function loadState() {
  const { data: { session } } = await supabase.auth.getSession();
  state.user = session?.user ?? null;
  state.household = null;
  state.me = null;
  state.role = null;
  state.offline = false;
  if (!state.user) return;

  try {
    Object.assign(state, await fetchMembership(state.user.id));
    writeJSON(CACHE_KEY, { userId: state.user.id, household: state.household, me: state.me, role: state.role });
  } catch (err) {
    // 讀不到（多半是離線）：有「同一個人」的快取就用快取，否則照原本報錯
    const cached = readJSON(CACHE_KEY);
    if (!cached || cached.userId !== state.user.id) throw err;
    Object.assign(state, { household: cached.household, me: cached.me, role: cached.role, offline: true });
  }
}

// 從資料庫讀取我的家庭、我自己、我的角色（原本 loadState 裡的查詢搬到這裡）
async function fetchMembership(userId) {
  const { data: membership, error } = await supabase
    .from('household_members')
    .select('role, households(id, name, invite_code)')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;

  const household = membership?.households ?? null;
  if (!household) return { household: null, me: null, role: null };

  const { data: me, error: meError } = await supabase
    .from('family_people')
    .select('id, display_name')
    .eq('user_id', userId)
    .maybeSingle();
  if (meError) throw meError;

  return { household, me, role: membership.role };
}

export function signInWithGoogle() {
  return supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: location.origin + location.pathname },  // ② 登入完回到現在這個網站
  });
}

export async function signOut() {
  await supabase.auth.signOut();
  clearPrefix('family-meals:');   // 🆕 登出後，不要在手機裡留下家人的資料
}