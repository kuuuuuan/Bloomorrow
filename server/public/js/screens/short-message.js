/**
 * Project: Bloomorrow
 * File: server/public/js/screens/short-message.js
 * Purpose: One-line message that disappears after three seconds.
 */
const $ = (id) => document.getElementById(id);

let toastTimer;
export function showMessage(msg) {
  const el = $('toast');
  el.textContent = msg; el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3000);
}
