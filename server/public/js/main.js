/**
 * Project: Bloomorrow
 * File: server/public/js/main.js
 * Purpose: Browser entry point: index.html loads only this file.
 *
 *   data/       where the numbers come from (database or console mock)
 *   screens/    which page to show and what is on it
 *   drawing/    the growing plant (canvas pixel art)
 *   grandma/    what Grandma says
 */
import { source, getState, now, onState, onConnection, DATA_MODE, FROM_NFC } from './data/data-source.js';
import { installConsoleCommands } from './data/console-commands.js';
import { currentScreen, watchForNewSeed, playNight, stopPlaying } from './screens/short-animations.js';
import { startNavigation, choosePage, showPage, goTo } from './screens/page-navigation.js';
import { updateHomePage, updateSleepButton } from './screens/home-page.js';
import { drawNightPage } from './screens/night-page.js';
import { drawWakeUpPage } from './screens/wake-up-page.js';
import { showCollectionPage } from './screens/collection-page.js';
import { showGardenPage } from './screens/garden-page.js';
import { updateGrandmaDialog } from './screens/grandma-dialog.js';
import { showMessage } from './screens/short-message.js';
import { drawGardenPages } from './screens/garden-shop.js';
import './screens/settings.js';
import { showConnectPage, showHealthPage, watchForFirstStart } from './screens/setup-pages.js';

const FRAMES_PER_SECOND = 12;

// ---------- Frame rendering ----------
function showFrame() {
  const state = getState();
  const screen = currentScreen(state, now());
  const page = choosePage(screen);
  showPage(page);
  if (page === 'night') drawNightPage(screen, state);
  if (page === 'wake-up') drawWakeUpPage(screen, state, now());
  if (state) drawGardenPages(page, state);
  if (state && page === 'home') updateSleepButton(state, now());
  updateGrandmaDialog(page, screen);
}

// ---------- Page navigation and data subscriptions ----------
startNavigation({ collection: showCollectionPage, garden: showGardenPage, connect: showConnectPage, health: showHealthPage });
installConsoleCommands({ playNight: (night) => { goTo('home'); playNight(night); }, stopPlaying });

onState((state) => {
  watchForFirstStart(state.setup);
  if (watchForNewSeed(state, now())) goTo('home');            // the phone went into the dock: show the planting
  updateHomePage(state);
});
onConnection((ok) => { if (!ok) showMessage(DATA_MODE === 'mock' ? 'No data' : 'Offline: reconnecting...'); });

// ---------- Optional NFC visit acknowledgement ----------
if (FROM_NFC) {
  source.reportNfcVisit().then((r) => showMessage(r.docked ? 'NFC: phone docked' : 'Hello from the dock tag')).catch(() => {});
}

// ---------- Start the application render loop ----------
setInterval(showFrame, 1000 / FRAMES_PER_SECOND);
showFrame();
