/**
 * Project: Bloomorrow
 * File: server/public/js/screens/grandma-dialog.js
 * Purpose: Grandma's dialogue box over the home page: bedtime reminders, good night,
 * and the morning check after a flower was added to the garden.
 */
import { say, sayText, speakForScreen, hush } from '../grandma/grandma-dialogue.js';
import { remindStage } from './choose-screen.js';
import { waitForPhone, remembered } from './page-navigation.js';
import { setGrandmaPicture } from '../grandma/grandma-picture.js';
import { source, getState, now, DEMO } from '../data/data-source.js';
import { GRANDMA_DAY_PRICE } from '../../shared/shop-items.js';
import { plantingTime, EARLY_BED_MINUTES, LAST_MINUTE } from '../../shared/plant-lifecycle.js';
import { canNap, napDew, GOOD_NAP_MINUTES, NAP } from '../../shared/nap-rules.js';
import { unlockAlarm } from './nap-alarm.js';
import { hhmmToMin, minToHHMM } from '../../shared/time-zone.js';
import { clock12 } from './home-page.js';

const $ = (id) => document.getElementById(id);
const box = document.getElementById('grandma');
const replies = document.getElementById('grandma-replies');
// const DEMO = DATA_MODE === 'mock';
const SNOOZE_MS = DEMO ? 30e3 : 5 * 60e3;       // demo: 30 seconds stand for 5 minutes
const PICTURES = { gentle: '', nudge: 'annoyed', worried: 'angry', angry: 'furious' };
const GRANDMA_DAY = [`Grandma Day ${GRANDMA_DAY_PRICE}`, useGrandmaDay, 'coin'];
const countdown = document.getElementById('last-minute');
let skipTime = false;
let napped = false;              // a nap was on screen: Grandma still has to say how it went

let open = null;                 // 'chat' | 'good-night' | 'morning' | 'remind'
let snoozedUntil = 0;

function show(kind, buttons, picture = '') {
  setGrandmaPicture(box.querySelector('.portrait'), picture);
  open = kind;
  countdown.hidden = kind !== 'last-minute';
  $('nap-length').hidden = kind !== 'nap';
  box.hidden = false;
  replies.replaceChildren(...buttons.map(([label, onClick, className = '']) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.className = className;
    b.addEventListener('click', () => { close(); onClick?.(); });
    return b;
  }));
}
function close() { open = null; box.hidden = true; hush(); }

/** The big button on the home page. */
export function startSleep() {
  const { user, plant, look, night, nap } = getState();
  const time = plantingTime(now(), user, look.grandmaDays.includes(night));
  if (plant || time === 'closed') return refuse('No more seeds tonight. Come on time tomorrow!');
  if (canNap(now(), user, nap)) return offerNap();
  if (time === 'day') {
    sayText(`It's still early, sweetie. You can go to bed from ${clock12(minToHHMM(hhmmToMin(user.bedtime) - EARLY_BED_MINUTES)).replace(/^0/, '')}.`);
    return show('chat', [['Ok!']]);
  }
  sayText(time === 'early' ? 'Going to bed early? Good, but only if you feel sleepy, dear.' : 'Good night, sweetheart!');
  show('good-night', [['Good night!', () => waitForPhone(true)]], 'sleepy');
}

let napMinutes = NAP.start;
function setNapMinutes(minutes) {
  const wasLong = napMinutes > GOOD_NAP_MINUTES, long = minutes > GOOD_NAP_MINUTES;
  napMinutes = minutes;
  $('nap-minutes').textContent = `${minutes} min`;
  if (long !== wasLong) sayText(long ? "That's a long nap, dear. You may wake up groggy." : "A little nap? I'll wake you up.");
}
document.querySelectorAll('[data-nap]').forEach((b) => b.addEventListener('click', () => {
  setNapMinutes(Math.min(NAP.max, Math.max(NAP.min, napMinutes + Number(b.dataset.nap) * NAP.step)));
}));

function offerNap() {
  napMinutes = NAP.start;
  setNapMinutes(NAP.start);
  sayText("A little nap? I'll wake you up.");
  show('nap', [['Start nap', startNap], ['Cancel']], 'sleepy');
}

async function startNap() {
  unlockAlarm();
  try { await source.startNap(napMinutes); } catch (e) { sayText(`${e.message}, sweetie.`); show('chat', [['Ok!']]); }
}

function afterNap(nap) {
  const dew = napDew(nap);
  sayText(dew ? "What a good nap! I saved a dewdrop for tonight's flower." : "You're up! No dewdrop this time, but tonight's flower will be just fine.");
  show('chat', [['Ok!']], dew ? 'happy' : '');
}

export function chat() {
  say('idle');
  show('chat', [['Ok!']]);
}

/** traits: the plant that was just added, for a line about last night. */
export function morningCheck(traits, answered = false) {
  if (answered) {                                // no watch: she already asked before the flower grew
    sayText('Thank you for telling me, dear. Your flower is in the garden now. See you tonight!');
    return show('morning', [['Ok!']], 'happy');
  }
  sayText('Morning kid! How was your night last night?\nDid you sleep well?');
  show('morning', [
    ['Very well!', () => { say('morning', { traits }, 'Good to hear that!\n'); show('morning', [['Ok!']], 'happy'); }],
    ['No...', () => { sayText("I'm sorry to hear that. Don't worry, I can give you a few tips. Let's try again tonight!"); show('morning', [['Ok!']], 'sad'); }],
  ]);
}

function refuse(line) {
  sayText(line);
  show('refused', [["I'm sorry, Grandma"]], 'refuse');
}

/** From the Mode buttons on the home page. */
export function offerGrandmaDay() {
  const { user, plant } = getState();
  if (!plant && plantingTime(now(), user) === 'closed') return refuse('Too late! No Grandma Day after thirty minutes. Come on time tomorrow!');
  sayText('Staying up late tonight? Just this once, Grandma will still plant your seed.');
  show('grandma-day', [GRANDMA_DAY, ['Cancel']]);
}

async function useGrandmaDay() {
  sayText('...');
  show('grandma-day', []);
  try {
    await source.useGrandmaDay();
    sayText("All right, just for tonight. Put your phone in the dock when you are ready, and I'll plant the seed.");
    show('grandma-day', [['Ok!']], 'happy');
  } catch (e) {
    sayText(`${e.message}, sweetie.`);
    show('grandma-day', [['Ok!']], 'annoyed');
  }
}

/** Every frame: open the bedtime reminder when it is due, and close the box when the page changes. */
export function updateGrandmaDialog(page, screen) {
  if (page !== 'home') {
    if (open) close();
    if (page === 'night') speakForScreen(page, screen);
    if (screen.name === 'nap') napped = true;
    return;
  }
  if (napped && !open && screen.name !== 'nap') {
    napped = false;
    const { nap } = getState();
    if (nap?.ended_at) return afterNap(nap);
  }

  if (screen.name === 'too-late' && !open && remembered.get('refused') !== screen.key) {
    waitForPhone(false);
    show('too-late', [["I'm sorry, Grandma", () => remembered.set('refused', screen.key)]], 'refuse');
  }
  if (open === 'too-late') {
    if (screen.name !== 'too-late') return close();
    return speakForScreen(page, screen);
  }
  if (screen.name === 'last-minute' && (!open || open === 'remind')) {
    show('last-minute', [['Go to sleep', () => waitForPhone(true)], GRANDMA_DAY], 'furious');
  }
  if (open === 'last-minute') {
    if (screen.name !== 'last-minute') return close();
    countdown.textContent = `0:${String(Math.min(59, screen.left)).padStart(2, '0')}`;
    return speakForScreen(page, screen);
  }

  if (screen.name !== 'remind') skipTime = false;

  const remind = screen.name === 'remind' && Date.now() >= snoozedUntil;
  if (remind && skipTime) {                      // demo: the other 4.5 of the 5 minutes
    skipTime = false;
    source.moveClock({ addMinutes: Math.min(4.5, LAST_MINUTE - screen.late) });
    return;
  }

  if (remind && !open) {
    show('remind', [
      ['Go to sleep', () => waitForPhone(true)],
      ['5 more minutes', () => { snoozedUntil = Date.now() + SNOOZE_MS; skipTime = DEMO; }],
      GRANDMA_DAY,
    ]);
  }

  if (open === 'remind') {
    if (screen.name !== 'remind') return close();
    setGrandmaPicture(box.querySelector('.portrait'), PICTURES[remindStage(screen.minutesLate)]);
    speakForScreen(page, screen);
  }
}
