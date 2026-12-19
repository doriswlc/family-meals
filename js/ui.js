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
  document.title = `${text}｜在家好好吃`;
}

export const refreshApp = () => window.dispatchEvent(new Event('app:refresh'));   // 🆕
// 1.50 → '1.5'、3 → '3'、null → ''
export function fmtQty(q) {
  return q == null ? '' : String(Number(q));
}
// 1, 2 → '1～2'；沒有上限就跟 fmtQty 一樣
export function fmtQtyRange(q, max) {
  return max == null ? fmtQty(q) : `${fmtQty(q)}～${fmtQty(max)}`;
}
// 🆕 Step 14：採買頁的「採買清單／庫存」切換列
export function shopTabs(active) {
  return `
    <nav class="seg-tabs">
      <a href="#/shopping" class="${active === 'list' ? 'active' : ''}">採買清單</a>
      <a href="#/shopping/stock" class="${active === 'stock' ? 'active' : ''}">庫存</a>
    </nav>`;
}