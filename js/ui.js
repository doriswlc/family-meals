// js/ui.js
export const $ = (selector, root = document) => root.querySelector(selector);

// 把使用者輸入的文字放進 innerHTML 之前，一定要先跳脫
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

export function setTitle(text) {
  $('#page-title').textContent = text;
  document.title = `${text}｜家庭飲食`;
}

export const refreshApp = () => window.dispatchEvent(new Event('app:refresh'));   // 🆕

// 1.50 → '1.5'、3 → '3'、null → ''
export function fmtQty(q) {
  return q == null ? '' : String(Number(q));
}