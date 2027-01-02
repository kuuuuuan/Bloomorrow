/**
 * Project: Bloomorrow
 * File: server/public/js/screens/settings.js
 * Purpose: Settings card: name, bedtime, and wake-up time.
 */
import { source, getState } from '../data/data-source.js';
import { goTo, remembered } from './page-navigation.js';
import { showMessage } from './short-message.js';

const $ = (id) => document.getElementById(id);
const close = () => { $('settings').hidden = true; };

// ---------- Open and populate the settings dialog ----------
$('btn-settings').addEventListener('click', () => {
  const { user: u, setup } = getState() ?? {};
  if (!u) return;
  $('set-bed').value = u.bedtime; $('set-wake').value = u.wake_time; $('set-name').value = u.name;
  $('set-tz').textContent = u.timezone;
  $('set-dock').textContent = setup.dockConnected ? 'Connected' : 'Not connected';
  $('set-health').textContent = setup.health === 'on' ? 'Connected' : 'Not connected';
  $('settings').hidden = false;
});

// ---------- Handle dialog dismissal, sign-out, and settings updates ----------
$('settings-cancel').addEventListener('click', close);
$('settings').addEventListener('click', (e) => { if (e.target === $('settings')) close(); });
document.querySelectorAll('#settings [data-open]').forEach((b) => b.addEventListener('click', () => { close(); goTo(b.dataset.open); }));
$('log-out').addEventListener('click', () => { remembered.remove('signed-in'); close(); goTo('login'); });
$('settings-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await source.saveSettings({ bedtime: $('set-bed').value, wake_time: $('set-wake').value, name: $('set-name').value });
    close();
    showMessage('Saved');
  } catch (err) { showMessage(err.message); }
});
