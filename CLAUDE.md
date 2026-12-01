# CLAUDE.md

This file guides Claude Code (claude.ai/code) when working in this repository.

## How to work with the user (read first)

- **Do exactly the task you were asked to do.** Don't extend its scope with extra mechanics, "safety" changes, balance tweaks or UX changes the user didn't request. The user wants a challenging game, so don't make it easier on your own initiative.
- **Ideas and suggestions:** list them in your final message as proposals ("I could also…"). If an idea seems necessary to finish the task properly, ask the user and get approval before implementing it (AskUserQuestion), not after.
- Fixing a reported bug means fixing its actual cause with the smallest change that does it. Don't remove or redesign working mechanics around it without asking.
- The user writes in Polish; reply in Polish. Code, comments and this file stay in English.
- **The local PC version (`release/RetroFootball.html`, built with `npm run build:single`) is rebuilt only when the user explicitly asks.** Don't regenerate it as part of other tasks; the file the user has shared with testers must stay as it is until they request a new one.

## Project

RetroFootball is a 2D pixel-art arcade football (soccer) game: 6v6 (1 GK + 5 outfield), one human against AI, running in the browser. Stack: **Phaser 3.80 (Canvas renderer), TypeScript (strict, noUnused*), Vite 8 (Rolldown bundler: use `build.rolldownOptions`, not `rollupOptions`), Vitest 5; Node 22.12+ required**. There are no image or audio files: sprites are drawn at runtime with Canvas 2D in `AssetGenerator`, and sounds are synthesized with Web Audio in `SoundManager`. User-facing docs: README.md (Polish) and ROADMAP.md.

## Commands

```bash
npm run dev                 # Vite dev server, http://localhost:3000
npm run build               # tsc type-check (noEmit) + vite build -> dist/
npm test                    # Vitest unit tests in tests/
npm run test:sim -- 2 1     # needs a build first: headless Chrome/Edge plays 2 matches of 1 min, AI-vs-AI and bot-as-human
npm run build:single        # release/RetroFootball.html: the whole game in one file, runs by double-click (file://)
npm run desktop             # build desktop/web and start the Electron app
npm run build:desktop       # Windows installer + portable exe in release-desktop/
npm run test:desktop        # one bot-as-human match inside Electron (-- --packaged: the built exe)
npm run test:lan            # LAN: UDP discovery + a whole match between two app instances on this PC (uses the existing desktop/web: rebuild it first, e.g. vite build --mode desktop)
npm run server              # build dist-server/ and run the online server (port 47780, PORT overrides)
npm run test:online         # builds desktop/web + server, then a whole match between two app instances through a local server
```

**Every automated run of the game must be silent** (the user works meanwhile): headless Edge gets `--mute-audio` (`scripts/sim-test.mjs`), Electron test/screenshot runs `setAudioMuted(true)` (`desktop/main.cjs` when `RF_QUERY` is set). Any new launcher must do the same.

```bash
```

**Distribution:**
- `vite.config.ts` uses `base: './'` (relative paths) so the build works under a GitHub Pages sub-path and from disk.
- The web build puts Phaser in its own chunk (`rolldownOptions.output.codeSplitting`), so a game update re-downloads only the ~120 kB game chunk. `chunkSizeWarningLimit` is raised because Phaser alone is ~1.2 MB.
- `--mode single` adds `vite-plugin-singlefile` plus an inline-favicon plugin and writes to `release/` (git-ignored). `scripts/rename-single.mjs` renames the output to RetroFootball.html.
- `.github/workflows/deploy-pages.yml` runs unit tests, builds, runs `test:sim -- 2 1` (headless Chrome on the runner; `--no-sandbox` is added when `CI` is set) and only then deploys `dist/` to GitHub Pages on every push to `main`. A failing simulation blocks the deploy. The repo needs Pages → Source: GitHub Actions.
- **Published:** remote `origin` = https://github.com/Koobanczykowaty/RetroFootball (public). The live game is https://koobanczykowaty.github.io/RetroFootball/ (Pages source: GitHub Actions). Every push to `main` redeploys it, so **pushing publishes**: only push when the user asks. **Testers play the Pages version**, not the single file. The version number is `GAME_VERSION` in GameplayConfig (shown in the menu) plus `package.json`/`package-lock.json` and the README heading; bump it only on request. The first push needed the user's interactive GitHub login; Claude's shell can't show that prompt.
- **Desktop app (P3 stage 2, Electron, Windows only; the user's choices):** `desktop/main.cjs` (Electron main, plain CommonJS) loads `desktop/web/index.html`, the single-file build from `vite build --mode desktop` (same as `single` but written to `desktop/web/`, so it never touches `release/`). `electron-builder` (config in package.json `build`) writes `release-desktop/RetroFootball-Setup-<v>.exe` (NSIS, not one-click) and `RetroFootball-<v>-portable.exe`, both unsigned. Like the single file, **it is built only when the user asks**.
  - The portable exe unpacks to a fixed `%TEMP%\RetroFootball` (`portable.unpackDirName`, the user's request): the Windows Firewall permission for LAN is tied to the program path, and the default folder name changed with every build. The folder is removed when the game closes and recreated at the same path.
  - Window 1280×720 (min 640×360), no menu bar, F11 toggles full screen, size/position/full screen saved in `<userData>/window.json`, single instance. localStorage lives in Electron's `<userData>`, separate from browsers. Navigation and new windows are blocked.
  - The app icon `build/icon.png` is generated from `public/favicon.svg` by `scripts/desktop-icon.mjs` (pure Node PNG encoder); no image files are committed. `desktop/web/`, `build/`, `release-desktop/` are git-ignored.
  - **Quit:** `desktop/preload.cjs` exposes `window.retroDesktop.quit()` (IPC `rf:quit`); `game/platform/Desktop.ts` `desktopApp()` returns it, or null in a browser. Only in the desktop app, the main menu has a red X button top-right (the user chose: main menu only, with confirmation). It is the last item of the menu navigator (↑ from the first button, pad), and Esc / pad B in the main menu ask the same question. `ui/ConfirmDialog` (YES / NO, NO focused, Esc = NO). Switching between menu and dialog waits one frame (`delayedCall(1)`) so the same Enter/Esc can't reach both.
  - `RF_QUERY=?sim=...` makes the app load that query, print `RF_RESULT <json>` (and `RF_BRIDGE function` if the preload bridge works) and quit: `scripts/desktop-test.mjs` uses it. `RF_SCREENSHOT=<png>` (optionally `RF_KEYS=Escape,Enter`) shows the window, presses the keys and saves a screenshot: used to check the quit dialog. A hidden window doesn't run the game loop (rAF).
  - Phaser is a devDependency on purpose: it is bundled by Vite, and as a dependency electron-builder packed all of node_modules/phaser (140 MB) into the app. The Pages workflow sets `ELECTRON_SKIP_BINARY_DOWNLOAD`.
- **LAN multiplayer (P3 stage 3, merged; tested by the user on two PCs; desktop only; the user's choices: 2 players, game list + IP entry, host sets the match and each player picks his own, a disconnect ends the match):**
  - `desktop/lan.cjs` (Electron main, Node built-ins): UDP beacon every 1 s on port 47771 (broadcast to 255.255.255.255 and each interface's subnet), TCP on 47770 with newline-delimited JSON, one guest (a second is refused). The page reaches it through `window.retroDesktop.lan` (preload, IPC `lan:*`).
  - `game/net/LanSession.ts` (`lan` singleton) speaks the protocol (see its header: hello/welcome/refused with version check, lobby, pick, start, input, snap, pause/resume/formation, leave) and keeps the `LobbyState`. `matchSetupFrom` builds the `NetMatchSetup` (seed, mode, teams, formations, both humans' options, the host's game speed).
  - The host runs the match (`MatchScene` with `net: { role: 'host' }`): P2's `RawInput` comes from the network, and after every step it sends `takeSnapshot(sim, events)` (`core/net/Snapshot.ts`: players, ball, match data, stats, formations, humans' hint state, change of ends, the frame's events). The guest builds the same `MatchSimulation` but never steps it: `applySnapshot` each frame, then the events go through the normal `onEvent`, so sounds/banners/camera are identical. The guest sends its input every frame. No client prediction (LAN latency is a few ms).
  - In LAN: only the local human's `HumanHud`; pause is shared (the guest sends pause/resume, its menu follows the host's state); no RESTART; MAIN MENU leaves; no auto-pause on window blur; the full-time panel's first button is LOBBY. `onPeerLost` ends the match (banner, back to `LanScene` after 3 s), except after full time.
  - Scenes: `LanScene` (host / found games / IP typing), `LanLobbyScene` (host: mode, length, CPU difficulty in co-op, stadium, team cards, formation, START when the guest is READY; guest: own team and formation in versus, READY). `TeamCard` (exported from TeamSelectScene) has a read-only mode.
  - Test: `?lantest=host|guest&ip=&minutes=` (`debug/LanTest.ts`) drives the protocol without the lobby screens, a bot on each side; `scripts/lan-test.mjs` runs two app instances (`RF_PROFILE` = separate user data) and checks both reach full time with the same score, the host saw P2's passes/shots and the guest got the snapshots. Single-instance lock is off in test mode.
- **Network sessions:** `game/net/NetSession.ts` is the interface the lobby (`LanLobbyScene`, used for LAN and online) and `MatchScene` use; `LanSession` and `OnlineSession` implement it. `LanScene` / `OnlineScene` call `setNet(...)`, the others use `net()`. Lobby types, `applyGuestPick`, `matchSetupFrom` (randomness passed in) and `matchOptionsFrom` (the `MatchOptions` for a setup, so host, guests and server build the identical match) are in `core/net/Lobby.ts`. In `MatchScene`, `isGuest` means "doesn't run the match": the LAN guest and both online players; `localIndex` is 0 for the lobby owner (role 'host'), 1 for P2.
- **Online (P3 stage 4, branch `online`; the user's choices: server built and tested locally first, hosting decided later; private rooms with a code first, matchmaking later; browser and desktop):**
  - Server: `src/server/RoomServer.ts` (pure logic, protocol in its header, unit-tested in `tests/RoomServer.test.ts` with fake connections) and `src/server/main.ts` (package `ws`, a devDependency like Phaser; a `setInterval(TICK_MS)` clock steps every running room). Built by `src/server/vite.config.ts` (Vite SSR) to `dist-server/main.js` (git-ignored). The server runs the match (`MatchSimulation` from `matchOptionsFrom`) and sends a snapshot per step to both players; they send input only when it changes. Everything from clients is sanitized (`sanitizeRaw`, lobby/pick/owner validation). Room codes: 4 chars without 0/O/1/I/L lookalikes. P2 leaving the lobby keeps the room; the owner leaving, or anyone leaving once a match started, closes it for both (`closed {reason: 'left'}`).
  - Client: `game/net/OnlineSession.ts` (`online` singleton, browser `WebSocket`, so it works on Pages and in Electron) and `OnlineScene` (CREATE A ROOM, JOIN WITH A CODE with code typing, SERVER address typing saved in `settings.onlineServer`, default `localhost`; `serverUrl()` adds `ws://` and port 47780). The ONLINE menu button is in both builds (after LAN on desktop). The owner's lobby status line shows the room code (`joinInfo()`).
  - Test: `?onlinetest=create|join&server=&code=&minutes=` (`debug/OnlineTest.ts`); `scripts/online-test.mjs` starts the server with `RF_TEST=1` (prints `RF_FULLTIME <json>` with telemetry per match) and `RF_TEST_CODE=TEST` (the first room's code), then two app instances; both must reach full time with the server's score, and the server must see both players pass or shoot.
  - Not done yet: hosting (a page on HTTPS can only reach `wss://` or `ws://localhost`), client-side prediction / smoothing of snapshots for real internet latency, matchmaking.
- Both builds were verified to run a full sim match: the single file from `file://`, and `dist/` served under `/RetroFootball/`.

Run `npm test` from **PowerShell**: under the Git Bash tool, Vitest 5 fails every suite at load ("Cannot read properties of undefined (reading 'config')") even though the tests pass. Build and `test:sim` work from both shells.

On this machine Node lives in `C:\Program Files\nodejs`, which may not be on the PowerShell PATH. Prefix commands with `$env:Path = "C:\Program Files\nodejs;$env:Path";`. Edge is at `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`.

**Verify gameplay changes** with `npm run build && npm test && npm run test:sim`. For visual checks, take a screenshot with `msedge --headless=new --virtual-time-budget=<ms> --window-size=960,540 --screenshot=<png> <url>` against `vite preview`.

Debug URL params (see `BootScene`):
- `?sim=N&minutes=M` runs AI-vs-AI matches; results go to `window.__RF_SIM__` and `<pre id="sim-result">`.
- `&human=1` makes team 0 driven by `debug/BotInput` through the real human input path, and pauses/resumes once with synthetic ESC key events.
- `&difficulty=easy|normal|hard` sets the CPU level for the run.
- `&stadium=narodowy|blokowisko` forces the stadium (normally random every match).
- `&p2=1` runs 2-player mode with a bot on each team.
- `&coop=1` runs co-op mode with two bots on team 0.
- `&cup=1` plays cup matches (a draw goes to extra time and a golden goal).
- `?scene=<Key>[&mode=2p|coop]` opens a scene directly.

Sim mode forces Phaser's `setTimeout` loop because rAF doesn't tick under headless virtual time.

## Architecture

`src/main.ts` sets up `Phaser.Scale.NONE` with its own `applyScale()`. It prefers integer zoom when that fills at least 85% of the window, otherwise it uses a fractional fit; both preserve 16:9.

Scenes: `BootScene` (generates textures) → `MenuScene` → `TeamSelectScene` (both teams, match length, difficulty, all stored in `Settings`) → `MatchScene` (`{ mode, playerTeam? }`). `ControlsScene` and `SettingsScene` are reached from the menu. `KitEditorScene` still exists but its menu button is **switched off at the user's request** (only `?scene=KitEditorScene` and the UI flow test open it); saved kits still apply.

**Core and client (P3 stage 1, merged).** The match runs in **`src/core`**, which has no Phaser, no browser APIs (`window`, `document`, `localStorage`), no `Math.random` and no imports from `src/game`. `tests/Core.test.ts` enforces this and also plays whole matches headless in Node to check determinism (same seed and inputs → identical match). `src/game` is the Phaser client.
- `core/MatchSimulation.ts` is one match: it builds the `MatchWorld`, runs the frame pipeline and the match flow (kickoffs, half time, change of ends, extra time, goals with the slow motion, formation changes, support runs) and owns the `HumanControl`s. Its API: `step(realMs, rawInputs[])` once per frame, `drainEvents()`, `pause()`, `resume(rawInputs)`, `changeFormation()`, plus public `world`, `match`, `actions`, `collisions`, `ai`, `humans`, `formations`, `ticks`, `lastDt` (game time simulated by the last step, over all its ticks, for animations), `renderAlpha`. Options: `seed`, `minutes`, `mustHaveWinner`, `formations`, `profiles`, `humans` (team, marker, pass/lob assist), `speedScale`, `telemetry`.
- **Fixed timestep:** `step` adds the frame's real time to an accumulator and runs as many fixed ticks of `TICK_MS` (1000/60 ms) as fit (none on a short frame, up to 3 with the client's 50 ms clamp); every tick of a frame uses that frame's input. So the match depends only on the seed and the input per tick, not on the frame rate (`tests/Core.test.ts` plays the same match at 60, 120 and 20 fps). Each tick first stores `prevX/prevY` (ball: also `prevZ`) on players and ball; `placeAt`/`reset` set them too, so teleports aren't interpolated. The views draw at `drawPos(entity, sim.renderAlpha)` (`game/view/Interp.ts`), between the previous and the latest tick, so 120/144 Hz displays stay smooth. A LAN guest never steps, so its `renderAlpha` stays 1 (the latest snapshot).
- Per tick (state 'playing'): every `HumanControl.update()` → `AISystem.updateTeam()` for both teams (humans' players skipped) → `Player.update()` → `CollisionSystem.update()` (separation, tackles, ball control, keeper saves, carried ball) → `Ball.update()` → `Ball.checkGoal()`.
- **Randomness:** `core/Rng.ts` (mulberry32) as `world.rng`; every gameplay decision uses it. The client picks the seed (`randomSeed()` in `MatchScene`; `MatchSceneData.seed` fixes it). Cosmetic randomness in the client (idle animation offsets, stars, team/stadium choice before the match) still uses `Math.random`.
- **Events instead of side effects:** the core pushes `MatchEvent`s to `world.events` (`core/MatchEvents.ts`): `sound` (cue = a `SoundManager` method name), `state` (transition), `goal` (slow motion starts), `celebrate` (slow motion over; `instant` when cut short by a pause), `goldenGoal`. `MatchScene.processEvents()` turns them into sounds, banners, camera zoom/shake, confetti and the full-time panel. Test metrics go through the `Telemetry` interface (implemented by `debug/SimReport`).
- **Input:** the client reads each human's devices (`game/systems/InputSystem` merges `KeyboardInput`, `GamepadInput`, `BotInput` into one `RawInput`) every frame and passes them to `step`. Edge detection and charging are in the core (`core/systems/InputTracker`), inside `core/HumanControl` (all human control logic: charged pass/shot/lob, tackles, switching, keeper, headers/volleys). `HumanControl.syncInput()` swallows keys still held (kickoff, keeper catch, resume).
- **Views:** `game/view/PlayerView` (sprite, animation frame from `Player.pose`/speed, selection marker), `game/view/BallView` (sprite, shadow, trail), `game/view/HumanHud` (power/stamina bars, keeper countdown, hint arrows, aerial marker). Core `Player`/`Ball` are pure data + physics.
- **Several matches per process:** the change of ends is per match (`MatchWorld.sides`, see below), and `tests/Core.test.ts` interleaves two matches to check they don't affect each other.

- [core/config/GameplayConfig.ts](src/core/config/GameplayConfig.ts) holds **every tunable value**: speeds, ball physics, keeper, match timing, `AI_PROFILES` per difficulty, teams, formation, input map. Balance changes go here.
- `config/Settings.ts` holds persisted user prefs (localStorage, wrapped in try/catch), including `language` ('pl' | 'en'; default from the browser language, switchable in SETTINGS).
- `config/i18n.ts` holds every UI string in Polish and English (`t()` returns the current language's `Strings`). **Never hard-code user-facing text**: add a key to both tables. Texts are read when created, so a language change restarts `SettingsScene`. Team names and the RETRO GAŁA logo are not translated. `applyPageLanguage()` sets the browser tab title (PL "Retro Gała", EN "RetroFootball") and `<html lang>` at startup and on a language change. In Polish, the start button and the kickoff banner say "HARATAJMY!" (user's choice). For screenshots in a given language, run Edge with `--lang=pl-PL` and a fresh `--user-data-dir`.
- `core/logic/PitchGeometry.ts` contains pure helpers: pitch bounds, `attackDir`, goal X, lane clearance, line-crossing prediction, formation and kickoff positions. `core/systems/MatchSystem.ts` is the clock and state machine.
- `core/systems/ActionSystem.ts` implements pass, passTo, lob, lobTo, shoot and tackle. **Human and AI use the same actions.** Stats are updated and sound events queued here.
- `core/systems/CollisionSystem.ts` is the single place that changes possession (`givePossession`). It fires `onPossession`, `onSave` and `onTackle` callbacks.
- `core/systems/AISystem.ts`:
  - Exactly one chaser per team, with hysteresis. The pass receiver always counts as the chaser.
  - Other players re-think their formation position every `decisionInterval` and steer toward it every frame.
  - The ball carrier decides between shoot, pass and dribble.
  - The goalkeeper predicts where a shot crosses the line and dives.
- Core entities: `Player` keeps its own `x/y/vx/vy`, steers toward a desired velocity (`steer`/`moveToward`), and has ms timers (kick cooldown, tackle, stun, pickup block, protect) and poses (kick, tackle, dive, celebrate, header) with `poseTimer`. `Ball` has `z`/`vz` for lobs and `isPowerShot` (the view draws the trail).
- UI ([src/game/ui/](src/game/ui/)): `Button` and `OptionSelector` implement `Focusable`, and `MenuNavigator` provides keyboard navigation (arrows, Enter/Space, Esc/Backspace). `Theme.ts` holds the palette and text styles. `HUD`, `MatchOverlay` (banners and full-time stats panel) and `PauseMenu` (with an embedded `ControlsPanel`) complete the set.

## Conventions and gotchas

- **Tournament** (menu TOURNAMENT; rules chosen by the user):
  - `logic/Tournament.ts` is pure, plain-JSON state and unit-tested. League: double round robin (circle method), 3/1/0 points, sorted by points, goal difference, then goals for. Cup: single knockout; 3/5/6 teams get first-round byes (`away: null`), and the next round is drawn when a round finishes (`advanceCup`). 3–6 teams, each `human` or CPU (0–6 people taking turns).
  - `config/TournamentStore.ts` keeps one saved tournament plus a trophy count in localStorage. `recordAndSave` counts a trophy when a human team wins.
  - `TournamentSetupScene` creates it. Starting replaces the saved one. The menu shows CONTINUE while one is unfinished.
  - `TournamentScene` shows the table and the current matchday, or the bracket, then the next match. A match with a person starts `MatchScene` with `tournament: TournamentMatch` (one human → '1p' on his side; two → '2p', P1 = home side 0). CPU vs CPU can be WATCHED (no humans) or SKIPPED (`simulateResult`, random, since teams have no ratings).
  - At full time `MatchScene.recordTournamentResult` saves the result, and the first fulltime button becomes CONTINUE (back to `TournamentScene`).
  - **Extra time:** `MatchSystem(…, mustHaveWinner)` for cup matches. A draw at 90' goes to state `'extratime'` (a break like half time), then kickoff and `MATCH.extraTimeMinutes` (30 game min, no change of ends), then `goldenGoal` (the next goal → fulltime). `MatchData.extraTime` / `goldenGoal`. HUD shows ET.
  - Sim: `&cup=1` plays AI-vs-AI cup matches and fails on a draw. The UI flow test saves a cup (in its own browser profile) and opens the tournament screens and a tournament match.
- **Formations:** `FORMATIONS` in GameplayConfig has two shapes, `'2-3'` (2 defenders + 3 forwards) and `'3-2'` (3 defenders + 2 forwards). There are no midfielders, by the user's choice. Index 0 is always the keeper and `TEAM_SIZE` = 6.
  - The human's formation is `settings.formation`, chosen on QUICK MATCH and changeable in the pause menu. A pause-menu change also updates the setting.
  - The CPU picks one at random every match. `MatchSimulation.formations` holds each team's current shape.
  - `changeFormation` keeps player indices and calls `Player.setFormationSlot`, so role and home can change mid-match.
  - At kickoff only `kickoffTakerIndex` (the most central forward) stands on the centre spot. `kickoffPositions(team, kicking, formation)` needs the formation.
  - The bot-as-human sim changes formation through the pause menu with real arrow keys (`formationChangeOk`).
- **Phaser key events can be delivered twice.** `KeyboardPlugin` re-processes the whole frame queue on each new DOM key event, and its duplicate check only catches an immediate repeat. So two different keys within one frame re-emit the earlier event object. Every key listener must dedupe with its own `createEventDeduper()` (see `MenuNavigator`, and `MatchScene` for ESC/P/M). Don't share one deduper between listeners, or one listener swallows the event for the others.
- **Human players / 2 PLAYERS mode:** all human control lives in `core/HumanControl.ts`, one instance per human (`MatchSimulation.humans`) with its own `InputTracker` and charge state; its hints and keeper countdown are drawn by `game/view/HumanHud`. Each human's devices are `MatchScene.devices` and `humanTeams` gives the team per player (P1 first). `MatchWorld.controlled` is a list per team.
  - Quick Match (`mode: '1p'`): one human with keyboard + pad sources.
  - 2 PLAYERS (`mode: '2p'`, menu button): P1 picks the team (`settings.playerTeam`) and P2 plays the other. Devices come from `Gamepad.padForPlayer`, which is re-evaluated every frame and unit-tested: with one pad, P1 = keyboard and P2 = pad 1; with two pads, P1 = keyboard + pad 1 and P2 = pad 2. Menus and pause (`PadEdges`) react to any connected pad (`connectedPads`). Formations are `settings.formation` / `formationP2`, and the pause menu has a formation row per human. Both human teams use `TEAMMATE_PROFILE` for their AI teammates.
  - Marker colours: p1 yellow, p2 green (`AssetGenerator.MARKER_COLORS`). **The renderer is Canvas, so `setTint` does nothing.** Coloured variants must be separate textures.
  - The sim `&p2=1` runs 2p mode with one `BotInput` per team (`BotInput` takes a team) and checks that both humans pass and shoot.
- **Co-op** (`mode: 'coop'`, the MODE row VERSUS/CO-OP on the 2 PLAYERS screen, `settings.twoPlayerMode`): P1 and P2 on the same team (`humanTeams = [t, t]`) against the CPU, with the difficulty and one shared `settings.formation` (one pause-menu row). Devices are the same as in 2p. The user chose these rules:
  - `MatchWorld.controlled` is a **list per team**. Each `HumanControl` keeps its own player (`controlled`), and `setControlled` refuses the partner's player, so a pass to the partner's player is received by the partner and the passer keeps his own.
  - `MatchSimulation.ballTaker` picks which human takes over a teammate who gains the ball: whoever already steers him; for the keeper, the human whose player is nearer our goal; otherwise the human whose player is nearer the carrier.
  - Kickoff: `release()` all humans, then `kickoffStartFor`: P1 on the central forward, P2 on the nearest other forward.
  - Changing MODE restarts `TeamSelectScene` (cards and rows differ). The HUD shows both tags side by side.
  - The sim `&coop=1` runs two bots on team 0 (each `BotInput` follows its own human's player) and fails if `humanPassP1/P2` or `humanShotP1/P2` never happen or on `coopSamePlayer`.
- **Xbox controller** (`systems/Gamepad.ts`, browser Gamepad API, "standard" layout):
  - Gameplay mapping: stick/D-pad move, RT sprint, A pass, B shoot, X lob/tackle, LB switch. `GamepadInput` is just another `InputSource` (alongside `KeyboardInput`), so charging and every mechanic work unchanged.
  - `PadEdges` turns held buttons into one-shot commands (up/down/left/right/confirm/back/pause/mute). `MenuNavigator` polls one on the scene `UPDATE` event while active, syncing on activate so a held A doesn't re-trigger. `MatchScene.update` polls one for Menu (pause) and View (mute).
  - Mapping and edges are pure and unit-tested (`tests/Gamepad.test.ts`). The input types live in `systems/InputTypes.ts` (no Phaser import).
  - The bot sim uses the `window.__RF_FAKE_PAD__` hook to press Menu and B (`padPaused`/`padResumed`).
  - Tested by the user on real hardware, including two pads.
- **No throw-ins, corners, offside or fouls, by design.** The user considers the bouncing boards a core feature (it keeps play fast). Don't propose adding set pieces. The user also considers the current balance OK, so don't retune it unasked.
- **Desktop browser only.** There are no touch or mobile controls (the user decided this); don't add them.
- **Controls:** arrows move, Shift sprints, S passes (hold to charge; without the ball it switches player), A lobs (hold to charge; without the ball it tackles), D shoots (hold to charge; without the ball it does nothing), W switches player, but only without the ball: with the ball W / pad LB do nothing (the user asked for this) (Space is no longer a gameplay key), Esc/P pause, M mutes. All charged actions reach full power after `BALL.maxChargeMs` (350 ms). These are defined in `INPUT_MAP`. Menus use arrows, Enter/Space and Esc only, because A/S/D are gameplay keys.
- **Key-event ordering:** Phaser emits `keydown-<KEY>` before the generic `keydown` for the same DOM event. A listener added while handling the first (e.g. the pause menu opened by ESC) still receives the second. `MenuNavigator.activate(i, openedBy)` ignores that exact event object; pass it whenever a key opens a menu.
- **Directional switching:** with an arrow held, W (pad LB, or S / pad A without the ball) uses `pickPlayerInDirection` from the current player, which looks within a ~70° cone and prefers players straight ahead. `HumanControl.switchTarget()` is side-effect-free and also drives the blue "next switch" hint arrow in `HumanHud`. With the ball, a yellow hint arrow marks the pass receiver from `ActionSystem.passTarget()`, the same side-effect-free lookup `pass()` uses, so the hint always matches the real pass. While the human's keeper holds the ball, `HumanHud` shows a countdown (text + bar) to the auto-kick.
- **Player switching** (Space, S without the ball, auto-switch after losing the ball) without a held direction uses `logic/PlayerSelection.pickPlayerForBall`. It is pure and unit-tested. Against an opponent carrier it prefers goal-side defenders over chasers, but that penalty scales with how fast the carrier runs at our goal (only 25% against a carrier standing or feinting, so a player right next to him is picked); for a loose ball it picks the player nearest where the ball is going.
- **Goalkeepers:** a keeper holding the ball can't be tackled (`CollisionSystem`), and AI chasers don't press him (`AISystem.updateOffBall`). When the human team's keeper gains the ball, the human controls him. He auto-lobs after `GOALKEEPER.humanHoldMax`, and control returns to a field player once he releases the ball (`HumanControl.update`).
- **Charged actions (human):** S, D and A are all "hold to charge, release to play". `InputTracker` tracks each with a `ChargeButton`; `HumanControl.chargeKind` says which one is charging, and only one charges at a time (`fireCharged`).
  - **Pass:** `ActionSystem.pass/passTo(…, power)` scales the normal speed by `1 ± BALL.passPowerRange`, so 0.5 = normal. The AI omits `power`. Normal pass speed is `passBaseSpeed + dist·passDistanceFactor`, clamped to 300–480 px/s, for everyone.
  - **Game settings** (SETTINGS, all humans, the AI is unaffected; the user chose these):
    - `settings.gameSpeed` (`GAME_SPEED_SCALE`: slow 0.8 / normal 1 / fast 1.2) (`MatchOptions.speedScale`) scales the world `dt` in `MatchSimulation.step`. The match clock, goal slow motion and the humans' key charging (`HumanControl.update(dt, inputMs)`) stay in real time.
    - `settings.passAssist`: 'auto' (default) or 'manual' = `pass(…, assisted = false)`, along the input with no receiver and no yellow hint arrow.
    - `settings.lobAssist`: 'manual' (default, `lobToSpot`) or 'auto' = the AI's auto-targeted `lob` (the charge is ignored).
    - Sim params `&speed=`, `&passes=`, `&lob=`. The sim runs a bot-as-human pass with `fast`, `manual`, `auto`.
  - **Lob (human):** with LOB: MANUAL (default), `ActionSystem.lobToSpot(p, dir, power)` has no auto-target. It flies along the input or facing direction and power sets the landing distance (`lobMinDistance..lobMaxDistance`). The teammate nearest the landing spot (within `lobReceiveRadius`) becomes the receiver. The AI and the keeper auto-kick still use the auto-targeted `lob`/`lobTo`.
  - Covered by `tests/ActionSystem.test.ts`.
- **AI spacing:** shape targets are pushed at least `AI_SPACING` (70 px) from teammates' targets or positions (`AISystem.spreadFromTeammates`, also applied to support-run targets), and a player re-thinks early when a teammate gets within ~40 px.
- **Keeper prediction:** `PitchGeometry.predictBallCrossing` simulates friction and touchline bounces (unit-tested). The keeper only reacts to a new kick after `AIProfile.gkReactionMs` (`Ball.kickAgeMs`).
- **Contact sliding:** in `CollisionSystem.separatePlayers`, the part of a player's velocity going into another player is turned sideways (`PLAYER.contactSlide`). Tackling and stunned players are excluded. The result is capped at the speed before the contact. Without that cap, sideways speed stacked up every frame of a long contact and players shot off toward the corners (fixed bug). The sim fails on any `overspeed` (a non-tackling, non-stunned player faster than 1.1× his sprint speed).
- The sim prints spacing / contacts / keeper metrics; these are informational, not pass/fail.
- **Support run after a pass (human and AI):** `MatchSimulation.startSupportRun` sets `Player.supportRunTimer` (`PLAYER.supportRunMax`) on the passer, for field players only. It is called after the human's S/A passes and, through `AISystem.onFieldPass`, after AI passes from `tryPass`. While the timer runs and the team has the ball, `AISystem.supportRun` moves the passer ahead of the ball in his lane instead of back to formation shape. Losing the ball ends it. The sim records `passerForward/Back` (human) and `aiPasserForward/Back` plus `aiPasserMovedPx` (AI), and fails if passers drop back more often than they go forward.
  - **Defenders** (user report: both defenders ran forward and the back line was empty): only one defender per team is on a support run at a time (a new defender run cancels the others), and a defender runs at most `PLAYER.defenderSupportRunLimit` past halfway. The sim counts `backLineEmpty` (informational).
- **Stamina** is fully restored for everyone at the kickoff after a goal or half time (`onStateChange`).
- **Keeper held-key sim test:** `MatchScene.keeperHeldKeyTest` runs in the bot-as-human sim. The forward charges a shot, the keeper takes the ball mid-charge, and the keeper must still hold the ball 1 s later (`keeperHeldKeyOk`). `BotInput.override` scripts the keys. With the input sync removed this test failed (verified before the core split).
- The sim checks per match only scripted events (pause/resume, keeper test, change of ends). Rare human actions (shot, pass, lob, directional switch) are checked over the whole run, because a short match may not contain them.
- **Own goals are allowed by design** (the user wants it that way). `shoot()` with the movement input pointing back toward your own goal strikes the ball along the input (a clearance; it can go in your own net). Passes and lobs into space follow the input too. This applies to everyone, including the keeper. Do not add own-goal protection.
- The only keeper-specific input rule: when the human takes control of the keeper, `InputSystem.sync()` swallows keys still held from defending (e.g. A used for a tackle, or D from an interrupted shot charge), so a keeper action needs a fresh press. The bot-as-human sim fails on `humanKeeperOwnGoal` (a keeper own goal while the bot only holds keys from before the catch).
- Difficulty: `AI_PROFILES` (easy/normal/hard) control the CPU team only. The human's AI teammates use `TEAMMATE_PROFILE`. The current level is shown in the HUD as `CPU: …`.
  - **Feints** (`feintReactionMs/feintBite/feintCommitMs`, `AISystem.readCarrier`): on easy and normal, a pressing CPU defender re-reads the carrier's direction only periodically. A sharp turn can fool him: he follows the old direction and does not tackle. Hard and `TEAMMATE_PROFILE` read every frame, exactly as before (the user asked to keep hard unchanged). The sim records `feintBites`.
  - CPU keepers on normal and hard were weakened at the user's request (`gkSaveChance`, `gkReactionMs`). `TEAMMATE_PROFILE` pins the old normal keeper values, so the human's keeper is unchanged.
- **Role traits** (`ROLE_TRAITS`, for everyone, kept subtle on purpose):
  - Forwards: +5% speed, +30% sprint stamina drain, +25% stamina regeneration, +0.08 shot accuracy, +5% shot speed.
  - Defenders: +0.08 tackle success.
  - Applied in `Player.update`, `ActionSystem.shoot` and the tackle resolution in `CollisionSystem`. The sim overspeed limit includes the role speed.

- **Teams change ends at half time.** In the first half team 0 attacks right; in the second half it attacks left. The state is the match's own `PitchSides` object (`PitchGeometry`), `world.sides` (players also hold it as `Player.sides`; snapshots carry `swapped`). Each `MatchSimulation` starts with a new one, and `changeEnds()` sets `swapped` on the halftime → kickoff transition and recomputes formation homes. `formationPosition` / `kickoffPositions` / `pickPlayerForBall` take it as a parameter. **Never check `teamIndex === 0` for direction**: always use `sides.attackDir(team)`, `sides.opponentGoalX(team)` and `sides.ownGoalX(team)`. `Ball.checkGoal()` returns the goal *side* (0 = left); the conceding team is `sides.teamDefendingSide(side)`. The HUD keeps team 0 on the left in both halves. The sim fails if teams aren't correctly lined up after the change (`swapOk`).
- Player ids are `teamIndex * 10 + formationIndex`. `homeX/homeY` is the formation position, not the kickoff position.
- Time units: the systems take `dt` in **seconds**. Player timers and config durations are in **ms**. `MatchSystem.update` takes ms. `MatchScene` clamps a frame to 50 ms.
- Match clock: `MATCH.fullTimeMinutes` (90) of game time over `settings.matchMinutes` real minutes. Half time is at 45.
- State transitions are handled in `MatchSimulation.onStateChange` (kickoff → reset positions, change of ends, stamina) and then reported as a `state` event to `MatchScene.onStateChange` (banners, whistles, full time). Goals: `MatchSimulation.onGoal`, then the `goal` event. Pause and resume are not treated as transitions.
- **Main menu background** (`MenuScene.drawBackground`), Polish accents at the user's request:
  - Warsaw's National Stadium (`drawNationalStadium`): an oval bowl with horizontal white-red facade bands, every other panel column shifted by 30% of a band. It has a crown of masts with a cable roof, a spire with a waving white-red flag (`addSpireFlag`) and a grass embankment sloping down behind the stands.
  - The Palace of Culture and Science (`drawPalaceOfCulture`) has flickering windows. These are separate rectangles, so `standTopAt(x)` leaves out windows the stands would cover.
  - Proportions follow the real buildings. Don't use the national emblem.
- **Audio** (`systems/SoundManager.ts`, all synthesized, 8-bit style at the user's request):
  - Every source goes through one master gain (volume, and mute via `soundEnabled`/M). Music has its own gain under it (`settings.musicEnabled`, the MUSIC row in SETTINGS).
  - Music and jingles are note data in `audio/Tunes.ts` (original compositions, pure and unit-tested). A look-ahead scheduler plays them.
  - Menu scenes call `playMusic('menu')`; it does nothing if that track is already playing. `MatchScene` plays `'match'` quietly plus the crowd (`startCrowd`/`stopCrowd`: murmur that swells on shots, saves and goals; no periodic chant, the user found it distracting).
  - At full time the music stops and a result jingle plays.
  - The AudioContext resumes on the first key or click; browsers block audio until then.
- **Headers and volleys** (`logic/Aerial.ts`, pure and unit-tested; tunables in `AERIAL`):
  - Ball height zones: below `volleyMinZ` (= `BALL.playerReachHeight`) is normal ground control, then volley, then header up to `headerMaxZ`.
  - A lob crosses these zones in ~0.06–0.1 s, too short to hit a key on. So the human presses D (shot) or S (pass) while the ball is on its way: `predictAerialContact` looks `pressWindowSec` ahead, and `HumanControl.updateAerial` keeps a pending strike that fires when the ball is in reach. `timingQuality` rewards late presses.
  - `ActionSystem.aerial` is shared by human and AI: headers are weaker and pushed down, a badly timed volley rises over the bar. With the ball in the air, S becomes a header pass instead of a switch.
  - The AI (`AISystem.tryAerial`) decides once per ball flight (`Ball.kickId`) with `aerialChance` / `aerialSkill` per profile.
  - A marker above the controlled player's head shows the chance: cyan for a header, green for a volley, white once pressed.
  - The bot presses too. The sim fails if no header or volley happens in the whole run (`aiAerial`, `humanHeader`, `humanVolley`).
- **Teams and kits:** `TEAMS` in GameplayConfig is the roster (6 teams with stable `id`s; Polish names stay untranslated). A match is between two of them, by side:
  - Side 0 is `settings.teamP1` (the left card: the human, or P1) and side 1 is `settings.teamP2` (the opponent or P2). The sim picks a random pair.
  - `settings.playerTeam` no longer exists. `MatchSceneData.playerTeam` (default 0) is only which side the keyboard human plays (the UI flow test uses it).
  - `config/Teams.ts` (pure, tested) applies the user's kit colours (`settings.kits`, from the kit editor) with `teamWithKits`. Changed kits get their UI colours derived from the shirt, or the stripe if the shirt is too dark. `matchTeam(side)` / `setMatchTeams` hold the current match's teams for the HUD.
  - Textures: `kit_<id>` / `kit_gk_<id>` for every team (cards, editor), regenerated on a kit change. `player_team0/1` / `player_gk0/1` for the two sides, regenerated by `MatchScene.create` before the players exist.
  - **Never index `TEAMS` by side**: use `this.teams[side]` (MatchScene) or `matchTeam(side)`.
  - `KitEditorScene` (menu button switched off for now) offers the team's own default colour plus `KIT_PALETTE` for shirt, stripe, shorts, socks and keeper. `OptionSelector` has an optional colour swatch for this.
- **Stadiums** (`STADIUMS` in GameplayConfig) are picked at random every match (the user's choice): `narodowy` (the original stadium) and `blokowisko` (housing estate). The estate has worn grass with bald patches, chalk lines, prefab blocks, a fence, a carpet beater, benches, trees and pipe goals, drawn in `Pitch.drawEstate`, and it uses the rag ball texture `ball_rag`.
  - Only the look differs: geometry and physics are identical (the user wanted the rag ball to look different only).
  - The kickoff banner shows the stadium name.
  - `?stadium=narodowy|blokowisko` forces one for testing. The sim records `stadium_<id>`.
- **Goal slow motion** (`MatchSimulation.onGoal` → `endGoalSlowMo`, client: `MatchScene.onGoal` / `celebrate`): `MATCH.goalSlowMoMs` real ms at `goalSlowMoScale` with the camera zoomed on the ball (camera bounds = game area). The match timers wait meanwhile; the banner, fanfare, confetti and celebration come after.
  - The HUD shares the camera, so it is hidden during the zoom.
  - Pausing ends the slow motion instantly.
  - The sim fails on `goalZoomStuck` (zoom or HUD not restored by the next kickoff).
- **Main menu players** (`MenuScene.update`, timeline `DUEL`) run a dribbling duel: run-in, feints, the cut past a lunging defender, then a chase. Roles and direction swap every round. To screenshot any animation under headless virtual time, the game loop must use setTimeout. Only the `sim`/`uitest` params force that (`main.ts`), so add a temporary param for the shot.
- In-match HUD: no "ESC pause" corner box (the user found it tacky). Only the mute indicator appears there, and only while muted.
- Depth layers: pitch 0, ball shadow 3, selection ring 4, players and low ball 5 + y·0.001, ball trail 9, high ball 10, fx bars 60, HUD 100, banners 190–201, panels 300, pause 400.
- Scene teardown: `MatchScene.onShutdown` (bound to the `SHUTDOWN` event) removes keyboard and game listeners. `MenuNavigator` unbinds itself on shutdown.
- **Encoding:** source files are UTF-8 and some contain non-ASCII characters (—, ◀, ↑). Edit them with the Edit/Write tools. PowerShell 5.1 `Get-Content`/`Set-Content` round-trips corrupt them.
- **Git:** repository on branch `main`, remote `origin` on GitHub (see Distribution; pushing publishes the site). Git is installed at `C:\Program Files\Git\cmd` and may not be on the PATH: prefix with `$env:Path = "C:\Program Files\Git\cmd;$env:Path";`. The commit author is configured locally as "RetroFootball Dev <dev@retrofootball.local>". Pass multi-line commit messages with `git commit -F <file>`; a PowerShell here-string piped to `-F -` doesn't work. `README.zip` in the root is the user's file; it is listed in `.gitignore`.

## Pixel font (approved by the user, merged)

- `assets/PixelFontGlyphs.ts`: hand-drawn 5-px glyphs (ASCII, Polish letters, arrows, ◀ ▶, — •), loosely inspired by Ubuntu.
- `assets/PixelFont.ts` builds a TrueType font from them in memory and registers it as `RetroGala` (FontFace API, normal and bold), so all Phaser texts keep colours, strokes and sizes. No font file ships. `BootScene` waits for it before the first text; if the browser rejects it, monospace is used.
- `Theme.UI.font` = `RetroGala, monospace`. One font pixel = 1/10 em, and **every font size is snapped** (`pixelFontSize`: 10, 20, 30…) so a font pixel is exactly 1, 2, 3… game pixels, on the sprites' grid. Strokes use `pixelStroke` (one font pixel). The user found unsnapped sizes "too high resolution", without pixel-art charm. Use `textStyle`/`titleStyle`/Button `fontSize` (all snapped); call `pixelFontSize` for any `setFontSize`.
- `tests/PixelFont.test.ts` checks that every UI character has a glyph and that the font file is structurally valid (checksum).
