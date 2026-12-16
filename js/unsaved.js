// js/unsaved.js
// 目前這一頁「有沒有未儲存變更」的檢查函式（一次只會有一頁在畫面上）
let check = null;

export function setUnsavedCheck(fn) { check = fn; }
export function clearUnsavedCheck() { check = null; }
export function hasUnsavedChanges() { return check ? check() : false; }