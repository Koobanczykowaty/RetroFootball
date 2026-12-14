# Mobile tester feedback: kickoff, camera zoom, touch layout editor

Date: 2026-12-14. Branch: `android` (touch controls live there). `pollena` may later
receive these changes by merging `android` into it, never the other way round.

## Why

Testers playing on phones reported three problems:

1. At kickoff the CPU attacks the taker immediately; in football the match starts with
   the taker playing the ball. On a phone there is no time to react.
2. Everything is too small: the whole pitch on a small screen.
3. The touch buttons can't be moved or resized.

Goal: make the game playable on a phone without making it easier in any other way
(the user wants a challenging game).

## 1. Kickoff: the defending team waits for the ball to be played (all modes)

**User's decision:** opponents wait until the kickoff is played, everywhere
(PC, touch, 2P, co-op, LAN, online, AI vs AI).

- A new core state flag, "kickoff pending", is set by `MatchSimulation.resetPositions`
  (every kickoff: start, after a goal, second half, extra time) and is part of the
  match state (snapshots carry it if the client needs it; it's core-only otherwise).
- While pending, every player of the team **not** kicking off, AI or human:
  - can't enter the centre circle (`PITCH.centerCircleRadius` from the centre spot):
    AI targets are pushed out of it, and any player inside is pushed back to its
    edge after movement (covers humans and contact sliding);
  - can't tackle or win the ball (`CollisionSystem`: no tackle success, no loose-ball
    pickup by that team; the ball isn't loose anyway while the taker holds it).
- The flag clears when the taker's team kicks the ball (any pass / shot / lob, i.e. the
  ball leaves the carrier), or the carrier leaves the circle with the ball (dribbling
  out counts as playing it, otherwise a human could stand in the circle forever).
- No time limit; the clock runs as before.
- The CPU kicking off behaves as now (it plays at once).
- Sim check: fail on any defending player inside the circle, or any tackle by the
  defending team, while the kickoff is pending (`kickoffIntrusion`). Unit test in
  `tests/Core.test.ts` for the flag clearing on a pass and on dribbling out.
- Determinism: everything in `src/core`, uses no randomness.

## 2. Camera zoom option (all platforms)

**User's decision:** a setting, for everyone.

- `settings.cameraZoom: 'full' | 'near' | 'close'` (≈ 1×, 1.4×, 1.8×, values in
  GameplayConfig), new SETTINGS row **KAMERA / CAMERA: CAŁE BOISKO / BLISKO /
  BARDZO BLISKO** (i18n keys in both tables).
- Default: `'full'` (unchanged on PC). On touch (the Android app, or the first touch
  in a browser) while the player has never chosen a value, `'near'` is used.
  Stored as "unset" until chosen, so the PC default stays full.
- With zoom > 1 the main camera follows the ball smoothly (lerp), clamped to the game
  area (`setBounds(0, 0, GAME_WIDTH, GAME_HEIGHT)`), and keeps the interpolated draw
  position. Kickoff snaps the camera.
- HUD, banners, overlays, pause menu, `HumanHud` screen parts and `TouchControls` move
  to a second, unzoomed UI camera (main camera ignores them, UI camera ignores the
  world). In-world markers (selection ring, hint arrows, aerial marker, power bars
  above players) stay on the world camera.
- Goal slow motion zooms from the current zoom (relative) and returns to it; the HUD
  no longer needs hiding since it is on the UI camera (the sim's `goalZoomStuck`
  check is adapted to compare with the chosen zoom).
- Purely client-side: LAN/online players each use their own setting.
- Sim: `&zoom=near|close` runs a match with zoom; the existing sims keep `full`.
  Screenshot check of each zoom level.

## 3. Touch layout editor (one size slider)

**User's decision:** one size slider for all buttons.

- `settings.touchLayout`: positions of PASS, SHOOT, LOB, SPRINT, pause and the stick's
  rest spot (game pixels), and `scale` (0.7–1.5, default 1). Missing/invalid → defaults.
- `TouchPad` takes the layout instead of the fixed `TOUCH_LAYOUT` (which becomes the
  default); radii and hit areas scale with `scale`. The stick still floats anywhere
  on the left half; its travel radius scales too. Unit tests for the scaled layout and
  the hit test with moved buttons.
- New scene `TouchLayoutScene` (**UKŁAD DOTYKU / TOUCH LAYOUT**), opened from SETTINGS
  and from the pause menu (returns to the paused match): pitch background, the controls
  drawn as in a match, drag any of them with a finger or mouse, a SIZE slider (−/+
  buttons too), RESET TO DEFAULT, BACK (saves). Positions are clamped to the screen;
  overlapping buttons are allowed (the player's choice).
- Keyboard/pad navigation works on the slider and buttons; dragging needs a pointer.
- **User's decision:** not on PC. The SETTINGS row and the pause-menu entry exist only
  while `touchActive()` (the Android app, or after the first touch in a browser).

## Approaches considered

- Kickoff: (a) wait until the ball is played — chosen; (b) just a longer protection
  time — rejected by the user.
- Zoom: (a) fixed zoom on touch only; (b) a setting for everyone — chosen.
- Button size: (a) one slider — chosen; (b) per-button size — more freedom, more
  complex editor.

## Non-goals

No balance retuning, no set pieces, no other mechanics. The single-file PC build,
desktop app and APK are not rebuilt unless asked. Nothing is pushed unless asked.

## Order

1 → 2 → 3, each verified with `npm run build && npm test && npm run test:sim` and
committed separately on `android`.

## Left to the builder

Exact zoom factors and follow lerp, the editor's visual style (existing Theme/Button
components), the slider widget (an `OptionSelector`-like control with steps of 0.1).
