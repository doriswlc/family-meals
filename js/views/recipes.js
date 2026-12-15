// js/views/recipes.js
import { setTitle } from '../ui.js';

export function render(container) {
  setTitle('食譜');
  container.innerHTML = `<section class="card"><p class="muted">食譜庫（Step 5）</p></section>`;
}