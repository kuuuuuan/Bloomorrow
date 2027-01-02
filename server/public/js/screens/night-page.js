/**
 * Project: Bloomorrow
 * File: server/public/js/screens/night-page.js
 * Purpose: Night page: one layout for waiting, planting, growing, crying and withered.
 */
import { drawNightPlant } from '../drawing/draw-night-plant.js';
import { fitPixelCanvas } from '../drawing/pixel-tools.js';
import { clock12 } from './home-page.js';
import { source } from '../data/data-source.js';
import { ringAlarm } from './nap-alarm.js';
import { closePlant, waitForPhone } from './page-navigation.js';
import { setGrandmaPicture } from '../grandma/grandma-picture.js';

const $ = (id) => document.getElementById(id);
const page = $('page-night');
const canvas = fitPixelCanvas($('night-plant'), { width: 104, height: 118 });

// ---------- Text shown for each night lifecycle state ----------
const TEXT = {
  waiting:  { title: 'Place your phone', sub: 'Put it in the dock to plant your seed', back: 'Cancel' },
  nap:      { title: 'Nap time', sub: 'Put your phone in the dock and rest', back: "I'm up!" },
  planting: { title: 'Planting your seed...', sub: 'Sleep tight' },
  growing:  { title: 'Garden is sleeping...', sub: '' },
  crying:   { title: 'Your plant is crying!', sub: 'Put your phone back in the dock' },
  withered: { title: 'Your plant wilted', sub: 'Every night is a new seed', back: 'back to garden' },
};

let shown = null;                // plant on screen, for the button
let napping = false;
let frame = 0;

// ---------- Render the current night state and plant ----------
function setText(id, text) { if ($(id).textContent !== text) $(id).textContent = text; }

export function drawNightPage(screen, { user }) {
  const name = screen.plant ? (screen.name === 'replay' ? 'growing' : screen.name) : screen.name === 'nap' ? 'nap' : 'waiting';
  napping = name === 'nap';
  shown = screen.plant ?? null;
  page.dataset.state = name;
  const text = TEXT[name];
  setText('night-title', name === 'growing' && screen.ready ? 'Good morning!' : screen.over ? 'Wake up!' : text.title);
  let sub = text.sub;
  if (name === 'growing') sub = screen.ready ? `Pick up your phone to see your ${screen.noWatch ? 'sprout' : 'flower'}` : `${Math.round(screen.t * 100)}% grown`;
  if (name === 'growing' && screen.noWatch && !screen.ready) sub = 'Your sprout will bloom in the morning';
  if (name === 'waiting' && screen.minutesLate >= 1) sub = `${screen.minutesLate} min past bedtime`;
  if (name === 'waiting' && screen.name === 'last-minute') sub = `Last chance! ${screen.left} seconds left`;
  if (screen.over) { sub = 'Pick up your phone'; ringAlarm(); }
  setText('night-sub', sub);
  setText('night-wake', clock12(user.wake_time));
  setText('night-back', text.back ?? '');
  $('night-back').hidden = !text.back;
  setGrandmaPicture($('night-advice').querySelector('img'), { crying: 'small-worried', withered: 'small-sad' }[name] ?? '');
  if (name === 'crying' || name === 'nap') {
    const left = Math.ceil(screen.cryLeft ?? screen.left);
    setText('countdown', `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
  }
  drawNightPlant(canvas, name, screen, frame++);
}

// ---------- Return to the garden or phone-placement view ----------
$('night-back').addEventListener('click', () => { if (napping) source.endNap(); else if (shown) closePlant(shown); else waitForPhone(false); });
