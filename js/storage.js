// js/storage.js
// localStorage 在某些情況會丟出錯誤（例如 Safari 無痕模式、容量滿了），一律包在 try/catch 裡
export function readJSON(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

export function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 存不進去就算了，只是離線時看不到而已
  }
}

// 刪除某個開頭的所有 key（登出時用）
export function clearPrefix(prefix) {
  try {
    Object.keys(localStorage)
      .filter(k => k.startsWith(prefix))
      .forEach(k => localStorage.removeItem(k));
  } catch {
    // 同上
  }
}