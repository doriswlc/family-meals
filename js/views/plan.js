// js/views/plan.js
import { setTitle } from '../ui.js';

export function render(container) {
  setTitle('計畫');
  container.innerHTML = `<section class="card"><p class="muted">計畫（Step 5）</p></section>`;
}