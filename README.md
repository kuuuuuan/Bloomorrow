# 115-1 CPD Project | Bloomorrow

Bloomorrow (formerly Dream Garden) is an interactive sleep-habit prototype. A phone docked beside the
bed triggers an ESP32/ESP8266 switch, the server records the event in SQLite,
and a pixel-art garden grows in a browser in real time. Grandma, the in-app
companion, offers bedtime reminders and a morning recap.

> **Prototype scope:** Sleep metrics are simulated; the project does not read
> sleep data from a health platform. It has one seeded user. The login page is a prototype: it opens the app
> without checking, saving, or sending what is typed.
> Do not treat the console endpoints, device transport, or generated sleep score as
> production authentication or medical advice.

## Contents

- [Features](#features)
- [Architecture and file guide](#architecture-and-file-guide)
- [Requirements](#requirements)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [Console commands](#console-commands)
- [Use a phone as the dock display](#use-a-phone-as-the-dock-display)
- [Sleep data and plant rules](#sleep-data-and-plant-rules)
- [Night lifecycle and scenes](#night-lifecycle-and-scenes)
- [Daytime naps](#daytime-naps)
- [Database](#database)
- [HTTP API and live updates](#http-api-and-live-updates)
- [ESP32 / ESP8266 dock](#esp32--esp8266-dock)
- [Remote access with Cloudflare Tunnel](#remote-access-with-cloudflare-tunnel)
- [NFC tag](#nfc-tag)
- [Tests](#tests)
- [Troubleshooting](#troubleshooting)
- [Assets and licensing](#assets-and-licensing)

## Features

- ESP32 or ESP8266 reads a physical dock switch and reports dock/undock events.
- Express serves the web client and JSON APIs; Socket.IO broadcasts live state.
- SQLite stores users, devices, dock events, simulated sleep sessions, and plants.
- A procedural canvas renderer turns sleep traits into a growing pixel-art plant.
- Grandma dialogue uses the server-side OpenAI API when configured, with local
  English lines as a fallback.
- Browser console commands can type mock sleep data, fetch a night from SQLite,
  and fast-forward it to wake-up time without hardware.
- One responsive phone screen: fills any phone, and is a 393 x 852 box on a computer.
- Bloomorrow interface from Figma: home, collection, planting calendar with a sleep
  overview, and one night page for waiting, planting, growing, crying, and wilted.
- Six flowers with bud, half-open, and open art.
- Dock setup pages (guide, Wi-Fi form, result) and an Apple Health permission page, as a
  clickable simulation. Home shows a dock button only while the dock is not connected.
- Works without a watch: the plant stays a sprout until three morning questions are answered.
- Icons in the overview show whether a number comes from Apple Health, the dock, or the user.
- Daytime naps of 5 to 60 minutes: a short nap that ends on time adds a dewdrop to
  tonight's flower.
- Bedtime rules: go to bed up to 2 hours early, get a one-minute last call 30 minutes
  after bedtime, then planting closes for the night.
- Coins for finished nights, a garden shop, and Grandma Day (50 coins) for a planned late night.

## Architecture and file guide

```text
bloomorrow/
├─ README.md
├─ 專案架構.md                      Architecture notes in Traditional Chinese
├─ firmware/dream_dock/            Arduino firmware for ESP32 / ESP8266
└─ server/
   ├─ server.js                    START HERE (server): HTTP routes and live updates
   ├─ grandma-ai.js                Grandma's generated lines (OpenAI)
   ├─ database/
   │  ├─ schema.sql                Tables and constraints
   │  ├─ garden-database.js        Every read and write of SQLite
   │  ├─ reset-sample-data.js      Delete and recreate the sample database
   │  └─ add-night.js              Add one past night
   ├─ tests/garden.test.js         Rules, time zones, and one full night
   ├─ cloudflared/                 Cloudflare Tunnel example
   └─ public/
      ├─ index.html                The page
      ├─ css/                      base.css, day-pages.css, garden-shop.css, night-pages.css, setup-pages.css
      ├─ images/                   Art exported from Figma
      │  ├─ garden/                Garden map (Tiled) and shop art
      │  ├─ growth/                Seed, soil, and bud / half / full heads of the growing plant
      │  └─ flowers/               small (calendar), medium (cards), large (details), locked
      ├─ js/
      │  ├─ main.js                START HERE (browser): starts everything below
      │  ├─ data/
      │  │  ├─ data-source.js      Picks one of the two sources
      │  │  ├─ database-source.js  Source 1: SQLite through the server
      │  │  ├─ mock-source.js      Source 2: numbers typed in the console
      │  │  └─ console-commands.js The garden.* commands
      │  ├─ screens/
      │  │  ├─ choose-screen.js    Which screen to show (bedtime, growing, crying...)
      │  │  ├─ short-animations.js Planting, fast growth, fetched-night playback
      │  │  ├─ page-navigation.js  Which page is visible
      │  │  ├─ home-page.js, collection-page.js, garden-page.js
      │  │  ├─ night-page.js       Waiting, planting, growing, crying, wilted
      │  │  ├─ wake-up-page.js     Growth replay and Good Morning
      │  │  ├─ nap-alarm.js        Sound when a nap is over
      │  │  ├─ garden-shop.js      Shop and the layered garden
      │  │  ├─ grandma-dialog.js   Reminder, nap time, good night, and morning check
      │  │  ├─ setup-pages.js      Connect the dock, Apple Health permission
      │  │  └─ settings.js, short-message.js
      │  ├─ drawing/
      │  │  ├─ draw-plant.js, draw-night-plant.js, flower-images.js
      │  │  └─ pixel-tools.js      Shared colors and pixel helpers
      │  └─ grandma/
      │     ├─ grandma-dialogue.js What she says and when
      │     └─ grandma-lines.json  Built-in lines
      └─ shared/                   Used by both the server and the browser
         ├─ sleep-to-plant.js      Sleep numbers -> plant appearance and flower species
         ├─ sleep-details.js       Sleep score and stages for the overview
         ├─ plant-lifecycle.js     When planting is open; growing -> crying -> withered / complete
         ├─ nap-rules.js           Nap length, opening hours, and the dewdrop
         ├─ connections.js         Dock and Apple Health: connected or not
         ├─ morning-answers.js     Three questions for a night without a watch
         ├─ sleep-advice.js        Grandma's Advice: which tip, and the facts for the AI
         ├─ shop-items.js          Shop items, prices, and coins
         └─ time-zone.js           Time-zone and night-boundary helpers
```

The browser uses native ES modules; there is no bundler or build step.

## Requirements

- Node.js **22 or newer**, as specified in `server/package.json`.
- npm (included with Node.js).
- Optional: Arduino IDE 2 and the ESP32 or ESP8266 board package for firmware.
- Optional: an OpenAI API key for generated Grandma dialogue.
- Optional: `cloudflared` for access outside the local network.

## Quick start

Run these commands from the project root in PowerShell:

```powershell
Set-Location .\server
npm install
```

Create `server\.env` with the values described in [Configuration](#configuration).
Then initialize sample data and start the server:

```powershell
npm run reset-sample-data
npm start
```

For automatic server restarts during development, use `npm run dev` instead of
`npm start`. The available scripts are `start`, `dev`, `reset-sample-data`, and `test`.

Open <http://localhost:3000/> to use SQLite, or
<http://localhost:3000/?data=mock> to type the data in the browser console.

`npm run reset-sample-data` is destructive: it removes the configured SQLite database and
its `-wal` and `-shm` sidecar files before recreating the sample user and
history. Back up any database you want to keep before running it.

## Configuration

Create a plain-text file named `server\.env`. These are the environment
variables read by the application:

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port for the application. |
| `DB_FILE` | `sleep.db` | SQLite database path, relative to the server process working directory unless absolute. |
| `CONSOLE_COMMANDS` | enabled unless exactly `false` | Lets console commands change tonight (`/api/console/*`). The old name `DEMO_MODE` still works. |
| `NFC_DOCK_FALLBACK` | disabled | Set to `true` to make a browser visit with `from=nfc` simulate docking. |
| `TZ_NAME` | `Asia/Taipei` in the seed script | Time zone assigned to the sample user during seeding. |
| `DEVICE_TOKEN` | generated during seeding | Optional fixed token for the physical device. If omitted, the seed script generates one and prints it. |
| `OPENAI_API_KEY` | unset | Optional server-side API key for generated Grandma dialogue. |
| `OPENAI_MODEL` | `gpt-6-luna` | Model name used by the OpenAI client; set this to a model available to your account. |

Example local configuration:

```dotenv
PORT=3000
DB_FILE=sleep.db
CONSOLE_COMMANDS=true
NFC_DOCK_FALLBACK=false
TZ_NAME=Asia/Taipei
# Optional:
# DEVICE_TOKEN=your-own-random-device-token
# OPENAI_API_KEY=your-api-key
# OPENAI_MODEL=your-available-model
```

Keep real API keys and Wi-Fi credentials out of source control. Without an
OpenAI key, Grandma uses the bundled `public/js/grandma/grandma-lines.json` text. If the remote
request fails, the browser also falls back to local lines.

Grandma's Advice in the Garden overview uses the same key. A rule picks the tip (the weakest
sleep rule), and the AI says it in Grandma's words with that night's numbers. Each night is
written once and saved; it is written again only when the night's data changes. Without a key,
or when the request fails, the built-in tip in `public/shared/sleep-advice.js` is shown.

## Console commands

Press F12, open **Console**, and type `garden.help()`. The two data sources use
the same commands; only typing sleep numbers is limited to mock mode.

**1. Mock: type the data** (`/?data=mock`, saved in the browser)

```javascript
garden.sleep({ hours: 7.5, deep: 22, rem: 26, wakeups: 1 })
garden.dock()       // phone in: a seed is planted
garden.wake()       // fast-forward to wake-up time
```

**2. Database: fetch the data** (`/`)

```javascript
garden.nights()                  // nights stored in SQLite
garden.fetchNight("2026-12-20")  // seed -> fast growth -> wake-up for that night
garden.fetchNight()              // latest past night
garden.live()                    // back to tonight
```

`fetchNight` only reads. It recalculates the plant from the current SQL numbers,
so an edit made in a database browser shows up the next time it runs.

| Command | Result |
|---|---|
| `garden.dock()` / `garden.undock()` | Phone in / picked up (3-minute crying countdown) |
| `garden.nap(20)` / `garden.napEnd()` | Start a daytime nap / get up |
| `garden.wake()` | Jump to wake-up time and pick up the phone |
| `garden.time("23:01")` / `garden.time(60)` / `garden.time("real")` | Jump forward (a time that has passed means the next day) / add minutes / real clock |
| `garden.user({ bedtime: "23:00", wake: "07:15" })` | Change the schedule |
| `garden.device("off")` / `garden.device("on")` | Dock not connected / connected (default) |
| `garden.device("fail")` | Dock not connected, and the next try to connect fails once |
| `garden.device("real")` | Follow the real board: not connected after 2.5 minutes without a signal |
| `garden.health("off")` / `garden.health("on")` | No watch, morning questions / sleep from Apple Health (default) |
| `garden.firstTime()` | First start: login, dock setup, Apple Health permission |
| `garden.resetTonight()` | Remove tonight's plant and today's nap, and refund Grandma Day |
| `garden.show()` | Print the current state |
| `garden.use("mock")` / `garden.use("database")` | Switch data source |
| `garden.profile("excellent")` | Mock only: excellent, standard, poor, random |
| `garden.saveNight("2026-12-20", { hours: 6, status: "withered" })` | Mock only: type a past night |
| `garden.resetAll()` | Mock only: back to the starting sample data |

In database mode, `dock`, `undock`, `wake`, `nap`, `napEnd`, `time`, `user`, `device`, `health`,
`firstTime`, and `resetTonight` change the real database and the shared server clock.

## Use a phone as the dock display

This mode uses the shared server clock and database, so changes made by console
commands on the computer appear on the phone in real time. Do not add
`?data=mock` to either URL: mock data is stored separately in each browser and
does not synchronize.

1. Connect the computer and phone to the same Wi-Fi network, or connect the
   computer to the phone's hotspot.
2. Find the computer's local IP address. On Windows, run `ipconfig` in a
   terminal and use the IPv4 address. On macOS, run
   `ipconfig getifaddr en0`.
3. From the `server` directory, start the app with `npm start`. Allow Node.js
   through Windows Firewall if prompted.
4. On the phone, open `http://COMPUTER-IP:3000/?demo`, replacing
   `COMPUTER-IP` with the address from step 2.
5. On the computer, open <http://localhost:3000/>, press F12, and select the
   Console tab. Commands entered there update the phone over the server.

The `?demo` flag speeds up Grandma's reminder cadence on that browser; it does
not select mock data.

```javascript
garden.time("23:00")    // Grandma starts the bedtime reminder on the phone
garden.dock()           // Plant a seed (do not use with a connected ESP8266 switch)
garden.undock()         // Make the plant cry (do not use with a connected ESP8266 switch)
garden.wake()           // Jump to wake-up and pick up the phone (with a connected switch: garden.time("07:00"), then lift the phone)
garden.resetTonight()   // Remove tonight's plant and start the demonstration again
```

## Sleep data and plant rules

Sleep data is currently generated from sample profiles. The first physical
dock of a night creates a simulated session if none exists, then replaces its
sleep-start time with the actual dock timestamp. The five sleep metrics and
actual sleep-start time map to the plant as follows:

| Rule | Sleep metric | Plant result | Needs improvement | Standard | Excellent |
|---|---|---|---|---|---|
| 01 | Total sleep | Garden experience (`growthBonus`) | Under 6 h: +10% | 6–under 7 h: +20% | 7 h or more: +30% |
| 02 | Deep sleep percentage | Stem height | Under 15%: 7 cm | 15–under 20%: 10 cm | 20% or more: 13 cm |
| 03 | Night awakenings | Leaf count and size | 3 or more: 6 small leaves | 2: 4 medium leaves | 0–1: 2 large leaves |
| 04 | REM percentage | Second flower of the color group | Under 20% | 20–under 25% | 25% or more: poppy or daisy |
| 05 | Seven-night bedtime standard deviation | Leaf symmetry | Over 60 min: asymmetric | Over 30–60 min: near-symmetric | 30 min or less: symmetric |
| 08 | Local sleep-start time | Flower species | 21:00–23:00: tulip, or poppy | 23:00–01:00: lavender | 01:00–03:00: forget-me-not; other times: sunflower, or daisy |

The overview also shows a sleep score, awake time, and stages. SQLite has no
columns for these yet, so `shared/sleep-details.js` estimates them from the five
metrics. If `sleep_score` or `awake_min` is added to `sleep_sessions`, the stored
value is used instead.

Color ranges include their starting time and exclude their ending time. For
example, exactly 23:00 maps to lavender. Regularity uses the population standard
deviation of the available bedtimes among the seven nights ending tonight.

Growth progress is calculated as:

```text
progress = (current time - planted time) / (wake time - planted time)
0.0–0.4  stem grows
0.4–0.7  leaves appear
0.7–1.0  flower opens
```

When the phone is picked up after wake time, a successful plant is marked complete and its `growthBonus` is
added to the user's cumulative `growth_total`. It is stored but not shown in the
current interface.

## Night lifecycle and scenes

The night date is determined in the user's time zone. A new day starts at the
user's wake-up time; earlier times belong to the previous night's record.

The home button follows the time of day. With the default schedule (bed 23:00,
wake 07:00):

| Time | Button | Result |
|---|---|---|
| 07:00–15:00 | Take a Nap | Choose a nap; after today's nap it reads Not Bedtime Yet. |
| 15:00–21:00 | Not Bedtime Yet | Planting is closed. |
| 21:00–23:00 | Go to Bed Early | A seed can already be planted. |
| 23:00–23:31 | Go to Sleep | Planting is open. Grandma Day extends this to wake-up time. |
| After 23:31, or once a plant exists | See You Tomorrow | No more seeds tonight. |

Grandma Day can be bought from wake-up time until 31 minutes after bedtime, as
long as tonight has no plant.

| Scene / status | Condition | Grandma / plant behavior |
|---|---|---|
| `idle` | Outside the bedtime reminder window and no plant is active | Daytime greeting. |
| `nap` | A daytime nap is running | Countdown, then Grandma wakes the user. |
| `remind` | Up to 30 minutes past bedtime and no plant yet | **5 more minutes** snoozes for 5 minutes (30 seconds with `?demo`); tone changes at 5, 15, and 25 minutes late. |
| `last-minute` | 30 to 31 minutes past bedtime | One-minute countdown; sleep or Grandma Day are still possible. |
| `too-late` | 31 minutes past bedtime without Grandma Day | Grandma refuses to plant tonight. |
| `planting` | First dock creates tonight's plant | Short browser-side seed-to-sprout animation. |
| `growing` | Plant is active and phone is docked | Plant grows according to elapsed time; after wake time it waits for the phone to be picked up. |
| `crying` | Phone is removed while the plant is growing | Three-minute rescue window; docking again resumes growth. |
| `withered` | The rescue window expires | Plant freezes at the pickup-time growth percentage. |
| `complete` | The phone is picked up after wake time | Growth reaches 100%, points are awarded, and the wake-up page replays the growth. |

The server checks lifecycle transitions every two seconds. It must remain
running for crying plants to wither and growing plants to complete, even if no
browser tab is open. Taking the phone out before wake time
starts the crying state. A phone left in the dock after wake time completes its
plant at the next bedtime.

## Daytime naps

A nap grows no plant. It can only add a dewdrop to tonight's flower, and a long or
late nap is never punished.

| Rule | Value |
|---|---|
| When | From wake-up time until 8 hours before bedtime (07:00–15:00 by default), once a day |
| Length | 5 to 60 minutes in steps of 5; starts at 20 |
| Over 30 minutes | Grandma warns that the user may wake up groggy |
| Dewdrop | Planned for 30 minutes or less, slept at least 5, and ended within 5 minutes after the alarm |

Picking up the phone or pressing **I'm up!** ends the nap. The browser may not play
the sound while the screen is off or another app is open, so set a phone alarm for
real use. These values are in `server/public/shared/nap-rules.js`.

The nap length and closing time follow common advice: 20 to 30 minutes, and not
after 3 p.m. ([Mayo Clinic](https://www.mayoclinic.org/healthy-lifestyle/adult-health/in-depth/napping/art-20048319)).
The 8-hour rule and the dewdrop are design choices, not research findings.

## Dock and Apple Health connection

Both count as connected unless changed in the app or with `garden.device()` and
`garden.health()`. The pages are a simulation: a web page cannot read Apple Health, and
the current firmware still gets its Wi-Fi and token from `secrets.h`. The Wi-Fi
password typed in the form is neither sent nor saved.

Planned flow for a real phone app: the app finds the dock over Bluetooth, sends it the
Wi-Fi name and password, and the dock then reports to the server over Wi-Fi by itself.
This needs an ESP32; the ESP8266 has no Bluetooth and would open its own temporary Wi-Fi
hotspot for the setup instead.

### A night without a watch

Run `garden.health("off")` before the night ends. The plant stays a sprout, and after
waking up the answers stand in for the watch numbers:

| Input | Values used by the plant rules | Plant result |
|---|---|---|
| Time in the dock | Minus 15 min to fall asleep and 10 min per awakening | Garden experience |
| Did you dream? | None / a few / a lot = REM 17 / 22 / 27 | Flower |
| Did you wake up at night? | Slept through / 1-2 times / often = 0 / 2 / 4 | Leaves |
| How does your body feel? | Refreshed 23, okay 18, still sleepy 16, tired or heavy 12 (deep) | Stem |

These values are game rules, not estimates of real REM or deep sleep, so the overview shows
the answers instead of a score and sleep stages. They are in
`server/public/shared/morning-answers.js`. Coins and the streak count the night either way.

## Database

`server/database/schema.sql` creates the schema automatically when the server opens the
database. All timestamps are UTC ISO-8601 strings; display and night-date
calculations use each user's IANA time zone.

| Table | Purpose | Notable columns |
|---|---|---|
| `users` | User settings and current dock status | `bedtime`, `wake_time`, `timezone`, `phone_docked`, `docked_at`, `undocked_at`, `growth_total` |
| `devices` | Devices linked to users | `device_token`, `is_demo`, `last_seen_at` |
| `dock_events` | Dock/undock history grouped by night | `event`, `night_date`, `created_at` |
| `sleep_sessions` | One set of simulated sleep metrics per night | `total_sleep_min`, `deep_pct`, `rem_pct`, `awakenings`, `sleep_start` |
| `plants` | Plant lifecycle and derived traits | `status`, `growth_pct`, `traits` (JSON text) |
| `garden_items` | Shop items a user owns, and Grandma Days | `item_id`, `price_paid`, `worn` |
| `connections` | Dock and Apple Health connection; no row means both connected | `dock`, `health`, `dock_id`, `wifi_name` |
| `morning_answers` | Answers for a night without a watch | `dreams`, `waking`, `body` |
| `advice` | Grandma's Advice written by the AI, one per night | `facts`, `line` |
| `naps` | One daytime nap per day | `day`, `started_at`, `minutes`, `ended_at` |

The seeded user is ID `1`; `?u=1` selects that user. This is a prototype
convenience, not access control. A database browser such as
[DB Browser for SQLite](https://sqlitebrowser.org/) can inspect or edit sample
sleep metrics. Editing a session does not change the stored plant, but `garden.fetchNight()`
always recalculates it from the current numbers.

Add data from the `server` directory without resetting anything:

```powershell
# date, bedtime, hours, deep %, REM %, awakenings (always user 1)
node database/add-night.js 2026-12-10 23:20 7.5 22 26 1
```

## HTTP API and live updates

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/dock` | Device endpoint. Requires `X-Device-Token` and JSON `{"docked": true}` or `{"docked": false}`. |
| `GET` | `/api/plants?u=1` | Plant history for the collection and the calendar. |
| `PATCH` | `/api/users/1` | Update `bedtime`, `wake_time`, and/or `name`. |
| `POST` | `/api/shop` | Buy a shop item, or show one that is owned: `{"item": "house/blue"}`. |
| `POST` | `/api/grandma-day` | Buy Grandma Day for tonight. |
| `POST` | `/api/nap` | Start a nap with `{"minutes": 20}`, or end it with `{"end": true}`. |
| `POST` | `/api/setup` | Save the connection: `{"dock": "off"}`, `{"health": "on"}`. |
| `POST` | `/api/morning-answers` | `{"night": "2026-12-20", "answers": {"dreams": "many", "waking": "never", "body": "okay"}}`. |
| `POST` | `/api/advice` | `{"night": "2026-12-20"}`. Returns `{"line": "..."}`, or `null` without an API key. |
| `POST` | `/api/grandma` | Request a generated dialogue line; returns `line: null` without a key, or an error if the provider fails. |
| `POST` | `/api/nfc` | Handles browser visits from an NFC-tag URL; only simulates a dock when configured. |
| `GET` | `/api/nights?u=1` | Nights that have sleep data. |
| `GET` | `/api/nights/2026-12-20?u=1` | One night with freshly calculated plant traits; read only. |
| `POST` | `/api/console/clock` | Advance, set, or reset the server clock. |
| `POST` | `/api/console/dock` | Dock or undock without hardware. |
| `POST` | `/api/console/reset-tonight` | Remove tonight's plant, dock events, and nap, and refund Grandma Day. |

Socket.IO clients connect with a user ID query parameter and receive a `state`
event immediately and whenever that user's state changes. The state includes
`serverNow` and `clockOffsetMs`; the browser uses this server clock rather than
its own wall clock for scenes.

Local device endpoint example:

```powershell
curl.exe -X POST "http://localhost:3000/api/dock" `
  -H "X-Device-Token: <device-token>" `
  -H "Content-Type: application/json" `
  -d '{"docked":true}'
```

## ESP32 / ESP8266 dock

### Wiring

The switch uses the board's internal pull-up. A pressed switch reads `LOW`,
which means the phone is docked.

| Connection | ESP32 D1 Mini | ESP8266 D1 Mini |
|---|---|---|
| Switch COM | GND | GND |
| Switch NO (normally open) | GPIO 26 | D5 / GPIO 14 |
| Status LED | Built-in LED (usually GPIO 2) | Built-in LED (D4, active LOW) |

The exact built-in LED pin can differ by board. A light phone may not press a
small microswitch reliably; a lever switch or a hinged platform can improve
mechanical contact.

### Flashing

1. In Arduino IDE 2, add the appropriate board package URL:
   - ESP32: `https://raw.githubusercontent.com/espressif/arduino-esp32/gh-pages/package_esp32_index.json`
   - ESP8266: `https://arduino.esp8266.com/stable/package_esp8266com_index.json`
2. Install the **esp32** or **esp8266** package using Boards Manager.
3. Copy `firmware\dream_dock\secrets.example.h` to `firmware\dream_dock\secrets.h`.
4. Set `WIFI_SSID`, `WIFI_PASS`, `DOCK_URL`, and `DEVICE_TOKEN` in `secrets.h`.
   Use the token printed by `npm run reset-sample-data`; it must match `devices.device_token`.
5. Open `firmware\dream_dock\dream_dock.ino`, select the matching board, and
   upload. The sketch detects ESP32 vs ESP8266 at compile time.
6. Open Serial Monitor at **115200 baud**. A successful connection reports
   Wi-Fi `CONNECTED`, HTTP `200`, and `STATE ACCEPTED`.

The device debounces switch changes for 1.5 seconds, retries failed state posts,
and sends a heartbeat every 60 seconds. The server considers a real device
online when its last heartbeat is less than 2.5 minutes old.

### ESP8266 D1 Mini with a microswitch

`dream_dock.ino` detects ESP8266 at compile time and selects its Wi-Fi and HTTP
libraries automatically. No firmware source changes are needed.

- Connect switch COM to GND and NO to D5 (GPIO14). The firmware enables the
  internal pull-up, so no external resistor is needed.
- Copy `firmware\dream_dock\secrets.example.h` to `firmware\dream_dock\secrets.h`
  and set `WIFI_SSID`, `WIFI_PASS`, `DOCK_URL`, and `DEVICE_TOKEN`.
- ESP8266 supports 2.4 GHz Wi-Fi only. Set `DOCK_URL` to
  `http://COMPUTER-IP:3000/api/dock`; do not use `localhost`. Update it and
  re-upload the firmware if the computer's IP address changes.
- To look up the seeded token without resetting the database, run this from
  the `server` directory and copy the `device_token` for the row labelled
  `ESP32 dock`:

  ```powershell
  node -e "import('better-sqlite3').then(({default:D})=>console.log(new D('sleep.db').prepare('SELECT * FROM devices').all()))"
  ```

  Do not run `npm run reset-sample-data` just to retrieve the token; that
  command deletes and recreates the sample database.
- In Arduino IDE, choose **LOLIN(WEMOS) D1 R2 & mini** or the matching
  ESP8266 board. After uploading, open Serial Monitor at **115200 baud**.
  Pressing the switch should report `RESPONSE: 200 (SUCCESS)`.

An HTTP `401` means the device token does not match the database. A
`CONNECTION ERROR` usually means the IP address, Wi-Fi connection, server, or
firewall needs checking. With a physical switch connected, use the actual
switch to dock and undock; use console commands only for `garden.time()`
and `garden.resetTonight()`. To finish a night, run `garden.time("07:00")` and lift
the phone. The device sends its actual
switch state every 60 seconds, so a console-simulated dock can be corrected
back to undocked at the next heartbeat.

> **Transport warning:** The firmware currently calls `setInsecure()` for
> HTTPS, so it does not validate the server certificate. This is acceptable
> only for a controlled prototype; it is not secure production transport.

## Remote access with Cloudflare Tunnel

Install `cloudflared` on the computer running Node, authenticate, then create
and route a named tunnel:

```powershell
cloudflared tunnel login
cloudflared tunnel create dream-garden
cloudflared tunnel route dns dream-garden dream-garden.example.com
```

Copy `server\cloudflared\config.yml.example` to
`%USERPROFILE%\.cloudflared\config.yml`, replace the hostname and credentials
path, then run:

```powershell
cloudflared tunnel run dream-garden
```

The ingress should forward the hostname to `http://localhost:3000`; Socket.IO
uses that same origin. Keep the host computer online. Do not enable an
interactive Cloudflare Access challenge on the device endpoint unless the
firmware is also changed to handle it. Before exposing a demo publicly, set
`CONSOLE_COMMANDS=false`; the prototype still has no user login or production-grade
device security.

## NFC tag

Use an NFC-writing app to store a URL such as:

```text
https://dream-garden.example.com/?u=1&from=nfc
```

The page displays a small NFC acknowledgment. If `NFC_DOCK_FALLBACK=true`, the
browser also posts to `/api/nfc`, and the server treats that visit as a dock
event for the selected user. This is an optional prototype fallback, not a
replacement for a reliable physical sensor. The phone screen may not be
visible while the phone is inside the dock, so display the garden on another
screen if desired.

## Tests

From the `server` directory:

```powershell
npm test
```

Tests use Node's built-in test runner and cover metric thresholds, bedtime
regularity around midnight, Taipei time-zone conversions, planting hours, naps,
and the dock/cry/rescue/complete/wither lifecycle. All 12 tests should pass. The lifecycle test creates and removes its
own temporary database. The full-night test docks at `2026-12-21T15:20:00Z`
(23:20 in Taipei), while planting is open.

### Manual mock-mode walkthrough

Restart the server with `npm start`, open
<http://localhost:3000/?data=mock>, press F12, and enter:

```javascript
garden.time("13:00")    // The button reads Take a Nap
garden.nap(20)          // Start a 20-minute nap
garden.time(20)         // Grandma wakes you up
garden.napEnd()         // Get up: a dewdrop is saved; press Ok!

garden.time("23:00")    // Grandma's bedtime reminder
garden.time("23:30")    // One-minute last call
garden.dock()           // Plant a seed, then wait 3 seconds
garden.wake()           // The flower opens with the dewdrop; press add to garden

garden.time("23:10")    // The next night
garden.dock()           // Plant a seed, then wait 3 seconds
garden.undock()         // The plant cries and starts its 3-minute countdown
garden.time(4)          // Advance 4 minutes; the plant withers
```

To try Grandma Day, choose it in the bedtime reminder before the last call ends, or
with the Mode button on the home page. It costs 50 coins.
This walkthrough is local to that browser; mock data does not synchronize with
another browser or a physical dock.

## Troubleshooting

| Symptom | Check |
|---|---|
| `npm install` fails while building `better-sqlite3` | Use a supported Node.js 22+ release and a compatible Windows build environment. |
| Browser shows Offline | Confirm the Node server is running, then check the browser network connection and tunnel if remote. |
| Device receives HTTP `401` | The firmware token does not match the token in the database. Re-seeding creates a new database and may generate a new token. |
| Device cannot connect to Wi-Fi | Use a 2.4 GHz network; captive-portal school/company Wi-Fi is not supported. |
| Device cannot reach the server | Verify `DOCK_URL`, host firewall rules, port, and that the server is running. |
| Grandma repeats local lines | No usable OpenAI configuration is available; local lines are expected fallback behavior. |
| Console says commands are off | `CONSOLE_COMMANDS` (or the old `DEMO_MODE`) is `false`; restart the server after changing `.env`. |
| NFC page opens but no plant appears | `NFC_DOCK_FALLBACK` must be `true`, and the visit must occur while planting is open. |
| Grandma refuses all day | Check `garden.show()`: `bedtime` uses 24-hour time, so `12:00` is noon and midnight is `00:00`. |
| Existing data disappeared after setup | `npm run reset-sample-data` intentionally deletes and recreates the selected SQLite database. |

## Assets and licensing

- Pictures in `public\images\` were exported from the team's Figma file. The bud and
  half-open heads in `images\growth\` were drawn for this project in the same style.
  Stem, leaves, and tears are drawn by `public\js\drawing\`.
- The Press Start 2P font is distributed with its license at
  `server\public\fonts\OFL-PressStart2P.txt`, and Oxanium with `OFL-Oxanium.txt`.
- `server\public\js\grandma\grandma-lines.json` contains the local English dialogue fallback.
- PlantStudio / plantstudio-js was used only as a visual reference; its source
  code is not included in this project.
