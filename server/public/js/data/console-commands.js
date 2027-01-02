/**
 * Project: Bloomorrow
 * File: server/public/js/data/console-commands.js
 * Purpose: The `garden` commands for the browser console (F12). Type garden.help().
 *
 * The same commands work with both data sources. Only typing sleep numbers is
 * limited to mock mode; in database mode the numbers come from SQLite.
 */
import { source, getState, now, DATA_MODE } from './data-source.js';
import { localHHMM, wakeAt } from '../../shared/time-zone.js';
import { plantingTime } from '../../shared/plant-lifecycle.js';
import { WAITING } from '../../shared/morning-answers.js';

const HELP = {
  both: [
    ['garden.nights()', 'list every night that has sleep data'],
    ['garden.fetchNight("2026-12-20")', 'fetch one night and fast-forward it from seed to wake-up'],
    ['garden.fetchNight()', 'same, for the latest past night'],
    ['garden.live()', 'leave the fetched night, back to tonight'],
    ['garden.dock()  garden.undock()', 'phone in / phone picked up'],
    ['garden.nap(20)  garden.napEnd()', 'start a daytime nap / get up'],
    ['garden.wake()', "jump to the wake-up time and pick up the phone"],
    ['garden.time("23:01")  .time(60)  .time("real")', 'jump forward to a time / add minutes / real clock'],
    ['garden.user({ bedtime: "23:00", wake: "07:15" })', 'change the schedule'],
    ['garden.device("off")  .device("on")', 'dock not connected / connected (everything starts connected)'],
    ['garden.device("fail")', 'dock not connected, and the next try to connect fails once'],
    ['garden.device("real")', 'follow the real ESP32/ESP8266: not connected after 2.5 minutes without a signal'],
    ['garden.health("off")  .health("on")', 'no watch: questions in the morning / sleep from Apple Health'],
    ['garden.firstTime()', 'first start: log in, connect the dock, allow Apple Health'],
    ['garden.resetTonight()', "remove tonight's plant"],
    ['garden.show()', 'current state'],
    ['garden.use("mock")  garden.use("database")', 'switch data source (reloads the page)'],
  ],
  mock: [
    ['garden.sleep({ hours: 7.5, deep: 22, rem: 26, wakeups: 1, start: "23:40" })', "type tonight's sleep, any subset"],
    ['garden.profile("excellent")', 'preset: excellent, standard, poor, random'],
    ['garden.saveNight("2026-12-20", { hours: 6, status: "withered" })', 'type a past night'],
    ['garden.resetAll()', 'back to the starting sample data'],
  ],
};

// ---------- Install the browser console API ----------
export function installConsoleCommands({ playNight, stopPlaying }) {
  // Print a concise snapshot without changing the current state.
  function show() {
    const s = getState();
    if (!s) return console.warn('No data yet.');
    const t = s.plant?.traits;
    console.table({
      data: DATA_MODE,
      clock: `${localHHMM(now(), s.user.timezone)} (night ${s.night})`, bedtime: s.user.bedtime, wake: s.user.wake_time,
      dock: s.setup.dockConnected ? 'connected' : 'not connected', appleHealth: s.setup.health,
      phone: s.user.phone_docked ? 'in dock' : 'out', plant: s.plant?.status ?? 'not planted',
      sleep: s.session ? `${(s.session.total_sleep_min / 60).toFixed(1)} h, deep ${s.session.deep_pct}%, REM ${s.session.rem_pct}%, wake-ups ${s.session.awakenings}` : '-',
      traits: t ? `stem ${t.stemCm} cm, ${t.leafCount} leaves, ${t.flowerType}, ${t.symmetry}, ${t.flowerColor}` : '-',
    });
  }

  // Convert command errors into readable console warnings.
  // Changing tonight always returns the screen to tonight. Mistakes print one readable line.
  const command = (fn) => async (...args) => {
    try { await fn(...args); } catch (e) { console.warn(`garden: ${e.message}`); }
  };
  const tonight = (fn) => command(async (...args) => { await fn(...args); stopPlaying(); });
  const mockOnly = (name, fn) => tonight((...args) => {
    if (DATA_MODE !== 'mock') throw new Error(`${name}() is for mock mode. Edit sleep_sessions in SQLite, or run garden.use("mock").`);
    return fn(...args);
  });

  function moveTo(value) {
    if (typeof value === 'number') return source.moveClock({ addMinutes: value });
    return source.moveClock(value === 'real' ? { reset: true } : { set: String(value) });
  }

  // Keep the command surface consistent between mock and database modes.
  globalThis.garden = {
    help() {
      const rows = DATA_MODE === 'mock' ? [...HELP.mock, ...HELP.both] : HELP.both;
      console.log(`Bloomorrow, data: ${DATA_MODE}\n\n${rows.map(([c, d]) => `${c}\n    ${d}`).join('\n')}`);
    },
    show,
    nights: command(async () => console.table(await source.listNights())),
    fetchNight: command(async (date) => {
      const latest = async () => (await source.listNights()).find((n) => n.night_date < getState()?.night)?.night_date;
      const night = date ?? await latest();
      if (!night) throw new Error('there is no past night yet');
      const data = await source.getNight(night);
      if (data.session.source === WAITING) throw new Error(`${night} still waits for the morning answers`);
      playNight(data);
    }),

    live: command(() => stopPlaying()),
    dock: tonight(async () => {
      const { user, plant } = getState();
      await source.setDock(true);
      if (!plant && plantingTime(now(), user) === 'day') console.warn(`garden: no seed yet, bedtime is ${user.bedtime}. Run garden.time("${user.bedtime}"), then garden.dock() again.`);
    }),
    
    undock: tonight(() => source.setDock(false)),
    nap: tonight((minutes = 20) => source.startNap(minutes)),
    napEnd: tonight(() => source.endNap()),
    wake: tonight(async () => {
      const s = getState();
      if (s?.plant?.status !== 'growing') throw new Error('nothing is growing tonight. Run garden.dock() first, or garden.fetchNight().');
      if (now() < wakeAt(s.plant.night_date, s.user)) await source.moveClock({ set: s.user.wake_time });
      return source.setDock(false);
    }),

    time: tonight(moveTo),
    user: command(({ wake, ...patch }) => source.saveSettings({ ...patch, ...(wake ? { wake_time: wake } : {}) })),
    device: command((dock) => source.saveSetup({ dock: dock ?? '' })),
    health: command((health) => source.saveSetup({ health: health ?? '' })),
    firstTime: command(() => source.saveSetup({ dock: 'off', health: 'ask' })),
    resetTonight: tonight(() => source.resetTonight()),
    use(mode) {
      if (!['mock', 'database'].includes(mode)) return console.warn('garden: use "mock" or "database"');
      const url = new URL(location.href);
      if (mode === 'mock') url.searchParams.set('data', 'mock'); else url.searchParams.delete('data');
      location.href = url;
    },

    sleep: mockOnly('sleep', (numbers) => source.setSleep(numbers)),
    profile: mockOnly('profile', (name) => source.setProfile(name)),
    saveNight: mockOnly('saveNight', (date, numbers) => source.savePastNight(date, numbers)),
    resetAll: mockOnly('resetAll', () => source.resetAll()),
  };
  console.log(`Bloomorrow: data = ${DATA_MODE}. Type garden.help() for the commands.`);
}
