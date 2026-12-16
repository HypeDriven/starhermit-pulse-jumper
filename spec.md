# Pulse Jumper — specification

Pulse Jumper is a one-button rhythm platformer in a neon geometric world. The runner auto-runs along a
course: jumps clear the low amber slabs, and a form change (PULSE ⇄ NOVA) phases through the tall violet
gates. Checkpoints, gems and the finish beacon score points. It is a StarHermit engine **script game**
(engine 1.62.0, host API 1.62, `engine.minor=62`), played natively by the StarHermit client and in
browsers by the engine's web runtime from one package.

## Files

| Path | What it is |
| --- | --- |
| `starhermit.txt` | Manifest: entry `native/main.ts`, capabilities `platform,storage,clipboard`, `server=score-script.js`, the actions and their key and pad defaults. |
| `native/main.ts` | Game flow, the fixed-step run, input, progression, achievements, score posting, lifecycle. |
| `native/screens.ts` | Every screen, the HUD and the touch buttons on `starhermit:ui`. |
| `native/render.ts` | The world on `starhermit:scene`. |
| `native/quality.ts` | The look per graphics tier and level. |
| `native/audio.ts` | Sound effects and the ambient loop on `starhermit:audio`. |
| `native/platform.ts` | Save, game options, legacy migration, the player, the clock, score posting, the board. |
| `native/i18n.ts`, `native/style.ts`, `native/game.ts` | Strings, the UI style sheet, typed facade over the rules. |
| `src/core/*.js` | The rules, content, save model, replay session and PRNG (pure ES modules, unchanged from the browser build). |
| `src/core/marks.js`, `chart.js`, `icons.js` | Practice marks; the beat strip and each course's track; the runner icons and their unlocks. |
| `src/progress.js` | The stored progress: normalize, merge, the browser build's cloud slot, legacy keys, the Daily streak. |
| `assets/strings.json` | Translations (nine locales, on the engine's `strings`; account lines are its `starhermit.*`). |
| `tools/ui-style.css` → `assets/ui-style.json` | The style sheet, converted with `npm run css`. |
| `score-script.js` | The platform script that range-checks a posted score for the `high-score` board. |
| `index.html`, `starhermit-files.json` | The web loader and file index from `npm run package` (never edited by hand). |

## Rules

- The run is simulated at a fixed 60 Hz (`STEP_SECONDS`): gravity −30 m/s², jump velocity 11 m/s, speed by
  stage (10–16 m/s). One command a step: `none`, `jump` (only when grounded) or `form` (toggles PULSE/NOVA).
  The latest input before a step is that step's command.
- A low slab (1.5 m) ends the run unless jumped. A gate (6 m) ends it unless the runner is NOVA.
- Score: checkpoints +50, gems +25, finishing +500, −10 per earlier failed attempt on the same stage this
  session (at most −100). Results show the breakdown.
- Challenges: **Move Limit** (at most 24 actions) and **Speed Target** (under 20 s). Finishing outside the
  limit shows "CLEAR — CHALLENGE FAILED".

## Modes and content

- **Learn**: three lessons (jump, form change, both); a mode card starts the first one not yet finished.
- **Journey**: 40 generated stages (every 8th a gold-bordered mastery trial); clearing a stage unlocks the
  next and keeps the best score per stage.
- **Daily**: one seed per UTC day, by the platform's clock (`serverNow`, the device's UTC date when offline);
  the best score per date is kept.
- **Practice**: difficulty 1–5, unranked. Press M (pad North) or the Mark button beside Pause while standing on the ground to drop a practice mark; a retry resumes from that mark (the attempt count carries on) instead of the start. A new stage or leaving Practice clears the mark.
- **Challenge**: the two constrained courses above.
- **Same course, five heats**: after clearing a Journey stage (and after any heat run), the results offer Heat 1–5, the same slabs, gates and gems at 0.8×, 0.9×, 1×, 1.12× and 1.25× the stage's speed (`heatLevel`; heat 3 is the stage itself). Heat runs are unranked and post nothing; clearing one stores `heatCleared["journey-N-hH"]`. Course codes `PJ1-J5H4` name a heat.
- **New drops**: free packs of three stages that arrive by UTC date (`DROPS`: Flip 2026-11-21, Wisp 2026-11-28, Gatekeeper 2026-12-05, Remix 2026-12-12). A pack not yet out shows "Arrives {date}"; a cleared stage shows ✓ and stays (`dropCleared`). Drop stages are unranked, post nothing and have codes `PJ1-K<pack><stage>`. The pieces below appear only in drop stages, so the 40 Journey stages, the Dailies and every stored replay play exactly as before.
  - **Gravity gates** (`kind: "flip"`): a teal ring the runner passes through; it turns the floor over, so the runner falls to the roof at y = 6 and runs there. Jump now lifts toward the floor you left (the button is still jump). Obstacles after the gate hang from the roof (`roof: true`) and play mirrored. A second gate turns it back.
  - **A third form**: on a level with `tri`, FORM cycles PULSE → NOVA → WISP. The wisp is a small amber-white shape (radius 0.3) that lasts 60 steps and then returns to PULSE (FORM ends it early). Amber **beams** (`kind: "beam"`) fill the course from a 0.75 m underside up and stop PULSE and NOVA; only the wisp fits under.
  - **Gatekeeper finish**: the last stretch of a Gatekeeper or Remix stage is a fixed wall (slab, gate, slab, slab, gate, slab) in front of the Gatekeeper, a looming crystal with a glowing eye, then the finish beacon.
- **Runner looks**: eight earned silhouettes and PULSE colors (Spark, Cube, Prism, Ring, Comet, Shard, Crown, Nova look), picked on the Runner looks screen from the title. Unlocks are derived from the progress (Journey stages 3, 8, 16 and 40 cleared, the three lessons, one Daily, a stage cleared at heat 5); locked looks show how to earn them. The choice is the game option `runnerIcon`. A clear that earns one adds "New runner look" to the results.
- **A track per course** (`trackFor`): every course has its own tempo (90–144 BPM), start offset and bassline, chosen so the greedy line's jumps and form changes fall as near the beat as that course allows (`alignment`). It starts at "Go!" and replaces the menu loop for the run, and the beat pulses on the checkpoint rings follow the run clock, so they land with the actions. A track still being rendered when the run starts is skipped (the menu loop plays on); pausing ends the track.
- **Beat strip**: during the countdown a strip lists every jump and form change of the course in order (J jump, N NOVA, P PULSE, W WISP) from the greedy line, with a legend that names the letters as strip letters, not keys. A wiped-out results screen says what the runner hit (slab, gate or beam) and what to do.
- **Timing offset**: Settings has Earlier/Later buttons (−100 to +100 ms in steps of 20; option `timingOffset`). It shifts the beat grid (the track's beats and the pulses) and the timing assist's recommended action point, so a player with audio or display lag can line the cues up. The rules and the window for a clean jump are not changed.
- Every level is validated offline by the solver (`validateLevel`); tests prove all 40 stages, the Dailies,
  lessons, practice and challenges completable.

## Screens

- **Title** over the drifting runner: Pulse Jumper, the tagline, ▶ PLAY, Daily, Journey, Learn, Help,
  Shared courses, New drops, Runner looks, Settings, Invite a friend (signed in) or Sign in with StarHermit (guest), the account note. The Progress
  rail (Journey stage unlocked, lessons, achievements) and the Today rail (the Daily line, "Playing as …"
  with the cloud-save state) sit beside the menu from 1024 logical px wide, under it on narrower windows.
- **Modes**: six cards (Learn, Journey, Daily, Practice, Challenge, New drops), each with Play; Back.
- **New drops**: a card per pack with its stages (✓ when cleared) or its arrival date. **Runner looks**: eight buttons (locked ones show their unlock). Both open from the title menu.
- **Journey**: the 40-stage grid (🔒 on locked stages; scrolls when taller than 46 % of the window).
- **Practice**: buttons 1–5. **Challenge**: two cards.
- **Countdown** 3-2-1 (60 steps a number), then "Go!" is announced.
- **HUD**: SCORE, the progress meter, the PULSE/NOVA badge, the pause button (II), the objective line.
  Touch devices also show FORM (left) and JUMP (right) buttons, swapped for the left-handed.
- **Pause**: Resume, Restart run, Help, Settings, Leave to title (two columns in a short landscape window).
- **Results**: headline, breakdown table, time · jumps · form changes, the best score, the leaderboard line
  and, for a signed-in Daily clear, the board's top five with the player's rank. Retry, Next stage (Journey
  and Learn), Mode select, Title.
- **How to play**: four cards with the player's effective keys. **Settings**: Left-handed touch controls,
  Timing assist (landing marker), and Open Options (the runtime's menu).
- Font sizes follow the browser build's `clamp(min, vw, max)` rules from the window's logical width.

## Controls

| Action | Keys | Pad | Touch |
| --- | --- | --- | --- |
| Jump | Space, ↑, W | A, D-pad up, stick up | right half of the course, JUMP button |
| Change form | F, ↓, S | B, X, D-pad down, stick down | left half of the course, FORM button |
| Pause / resume | Escape, P | Start | II button |

Mouse clicks on the course act as taps. Left-handed mirrors the course halves and the buttons. Players
rebind keys and pads in the runtime's Options.

## Look

The browser build's three.js r185 scene, ported to `starhermit:scene`: sky dome in WGSL (gradient, horizon
glow, twinkling stars, striped synth sun), dark floor with a one-pixel grid (a WGSL plane) and a roughness
noise map, lane edges, instanced skyline, amber slabs with neon edges, violet gate arches with spinning
swirls, bobbing gems, checkpoint rings pulsing at 112 BPM, the finish beacon, beat particles, the runner
(emissive sphere, gyro ring, point light, halo, motion trail) and the chase camera that frames portrait
windows. Punctual light intensities are ÷ π (engine light units); reflections use
`new RoomEnvironment(renderer)` moved down 3.5 m (r183+), environment intensity 0.55, the floor its own
envMap at 0.05.

Per graphics tier (art by `frame().quality`; shadows, AO, bloom, grade and AA from the level's `levelSettings()`; particle counts scale with the level's particle budget up to 2×). At each tier's first level:

| Tier | Shading | Shadows | AO | Bloom / grade | AA | Reflections | Particles | Detail |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Low | Lambert | off | off | off | off | off | off | plain |
| Balanced | standard | 1024 | off | on | FXAA | on | low | detailed |
| High | clear-coated physical | 2048 | on | on | SMAA | on | high | detailed |
| Ultra | clear-coated physical | 4096 | high | on | MSAA | on | high | detailed |

Bloom: strength 0.7, radius 0.45, threshold 0.86. Grade (linear): contrast 0.18, saturation 1.12, cool
shadows / warm highlights, vignette 0.28. Reduced motion stops the beat pulse, the twinkle, the bob and the
shake. The death shakes the camera.

## Audio

Authored clips per event (jump, form change, checkpoint, gem, death, win, UI; variants in turn) on the
effects and interface buses, and the ambient kick-and-bass loop rendered once into a clip and looped on the
music bus. Clips load at once on start; the loop waits for the mixer. Volumes, mute and the voice limit are the
runtime's Options. A hidden window silences everything.

## Platform

- **Save**: progress (`src/progress.js`) is the engine save, on the device and in the cloud slot. Two
  devices' copies merge (higher unlock, best score per stage and per date, union of lessons and
  achievements). The browser build's cloud slot (its whole save document as JSON under `game:<slug>`)
  shows as foreign: it is merged in, with its left-handed and timing-assist options, and replaced once.
  Guests' old browser localStorage cannot be migrated.
- **Options**: left-handed and timing assist are engine settings. The browser build's per-player settings
  keys are adopted when they are game options, then all of them are removed (volumes, mute, graphics,
  reduced motion, high contrast, larger text, language, `audio.options`, `graphics.gpu.*`).
- **Leaderboard**: signed in, a finished Journey, Daily or Challenge run (cleared or wiped out) posts its
  total (≥ 0) through `score-script.js` (`leaderboards.submitScore`), and the
  results show the rank. Practice and lessons post nothing. Scores are range-checked by the server script
  (0–100000); per the solo policy, they are not re-simulated server-side.
- **Achievements** (local, announced): First Clear, Journey Complete, Tutorial Graduate, Oof (wiped out
  without an action), Seven-Day Pulse (Daily cleared seven UTC days in a row).
- Sign in and Invite a friend use `requestSignIn` and the platform invite link (copied to the clipboard).

## Localization and accessibility

Nine locales (en-US, en-GB, es-419, es-ES, de-DE, fr-FR, fr-CA, pt-BR, it-IT) in the interface language
the runtime reports. Screen readers hear the objective, "Go!", achievements and the results through
`ui.announce`; every control has a name. High contrast swaps the UI tokens; larger text and interface size
are the runtime's.

## Lifecycle and determinism

Pausing, a hidden window (pauses the run) and slow frames cost no simulated time: the run, the countdown
(180 steps) and the half-second beat before the results (30 steps) all count fixed steps. The world is
drawn between steps by the frame's interpolation. Cosmetic randomness (shake) never touches the rules.

## Checks

- `npm run test:unit`: rules, replay, golden runs, fuzz, the level validator, save, progress and i18n.
- `npm run test:native` (`tests/native.mjs`): web index up to date, `tsc`, `starhermit check .` with no
  warnings, and the render-check play scripts in `tests/native/` — Journey stages 1–2 by keys, the three
  lessons on a portrait phone by touch, the Speed Target challenge in a phone held sideways by course
  taps, the menus (Help keys, timing assist, attempt penalty, pause), and today's Daily (written at test
  time). Scripts come from `npm run plays` (`tools/gen-plays.mjs`): the solver's commands become key or
  touch lines at measured offsets (keys: tick F − 180 after the starting line; touches a further 2 ticks).
- `npm run test:browser` (`tools/browser-play.mjs`): the package in GPU Chrome at desktop, phone and
  landscape (DPR 3), played to the results with no console errors.
- `npm run package` after every change.

## Known limitations

- The grid is a WGSL plane: `LineSegments` that cross the camera's near plane draw as filled shapes on the
  engine (reported), and GridHelper's lines run behind the chase camera.
- Synthesized fallback blips while a clip loads are not ported (a clip still loading is silent).
- The old Graphics panel's per-effect overrides, render scale and FPS readout are the runtime's Options.
- The old dev `server.js` (static hosting, replay-validated local board) is gone; the platform board is
  the only leaderboard.

<!-- regional-localization:start -->

### Regional interface languages

The string tables include complete regional variants for `fr-BE`, `de-BE`, `en-SG`, `en-HK`, `en-BQ`, `es-CO`, `de-IT`, `fr-IT`, `es-CL`, `es-AR`, `es-EC`, `de-BR`. These reuse the corresponding existing translations in their language family. The runtime can resolve the exact regional tag. Language selection is available from the game’s Options panel or F2 and is saved per player in `ui.language`. Changes apply during play. Additional national, regional and indigenous language packs are only shipped once every English message has a translation with intact placeholders and markup. Complete additional language tables: `ja-JP`, `nl-BE`, `zh-SG`, `ms-SG`, `ta-SG`, `zh-HK`, `yue-HK`, `nl-NL`, `fi-FI`, `sv-FI`, `et-EE`, `id-ID`, `vi-VN`, `da-DE`, `lb-BE`, `co-FR`, `eu-FR`, `ca-FR`, `oc-FR`, `sl-IT`, `fur-IT`, `ca-IT`, `oc-IT`, `ca-ES`, `eu-ES`, `gl-ES`, `su-ID`, `bew-ID`, `km-VN`, `ru-FI`, `ru-EE`.

<!-- regional-localization:end -->

## Engine 1.62.0

Browser play uses the StarHermit 1.62.0 web runtime on WebGPU, or WebGL 2 where WebGPU is missing. Automatic ray-traced shadows are enabled on supported Vulkan devices, with mapped-shadow fallbacks elsewhere. Packaging creates block-compressed runtime textures and compressed glTF copies, retaining original image fallbacks.

The help screen replays through retained native UI while its contents, options, layout and key bindings are unchanged.

Browser rendering uses the engine's asynchronous pipeline creation so newly encountered materials do not stall the page. Native play retains the engine's synchronous pipeline behavior.

**Frame rate (host API 1.55 `setTargetFps`).** Under a finger (`primaryPointer() === "coarse"`) the game caps itself at 30 frames a second on the phone graphics levels (`levelIndex` ≤ 3), where steady 33 ms frames replace uneven ones; elsewhere, the title included (the idle run shows behind its wash), there is no game cap. The run steps on the fixed update, so jump timing is unchanged. The engine sets the cap aside while its menus are open, and the player's Frame rate limit still applies.

**Still scenery (host API 1.55).** Each level's floor, grid, lane edges, skyline towers and caps, slabs with their caps and neon edges, gate pillars and bars, and the finish beacon are `movable = false`, so shadow maps cache the obstacles from the first frame. The runner, gems, gate swirls, checkpoint rings, landing marker, particles and the camera-following sky stay movable. The sky's time uniform stays: its clock freezes under Reduced motion and drops to 0 on a still sky.

Higher graphics tiers use native per-object motion blur for moving pieces and effects. Camera motion stays sharp, lower tiers omit the effect, and the runtime's Motion blur and Reduce motion preferences remain authoritative.

On engine 1.53.0 and later, browser play through WebGL 2 compiles a frame's shader programs together and holds that frame until they are linked, blends skinned meshes in one pass, reuses the window pass's depth, and uses a hardware WebGL 2 context when WebGPU's adapter is software.

On engine 1.62.0 (host API minor 62), slow devices get the engine's resolution and quality budget at the lowest graphics levels.
