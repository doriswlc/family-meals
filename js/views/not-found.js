// js/views/not-found.js
import { setTitle } from '../ui.js';

export function render(container) {
  setTitle('找不到頁面');
  container.innerHTML = `<section class="card"><p>這個頁面不存在。<a href="#/">回首頁</a></p></section>`;
}