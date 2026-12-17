// js/main.js
import { startRouter } from './router.js';

startRouter(document.getElementById('app'));

// 🆕 註冊 Service Worker（瀏覽器不支援就略過）
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js')
    .catch(err => console.warn('Service Worker 註冊失敗', err));
}

// 🆕 離線提示
const banner = document.getElementById('offline-banner');
const updateOnline = () => { banner.hidden = navigator.onLine; };
window.addEventListener('online', updateOnline);
window.addEventListener('offline', updateOnline);
updateOnline();