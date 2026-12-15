// js/views/shopping.js
import { setTitle } from '../ui.js';

export function render(container) {
  setTitle('購物清單');
  container.innerHTML = `<section class="card"><p class="muted">購物清單（Step 5）</p></section>`;
}