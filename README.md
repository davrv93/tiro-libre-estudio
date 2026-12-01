# Tiro Libre · Estudio de escenas

Two single-file, offline HTML deliverables built on the same lightweight Three.js engine:

- **`TiroLibre.html`**: a cinematic replica of a direct free-kick goal as seen in a night TV broadcast. It includes a full stadium with crowd and flags, ball physics (Magnus effect and drag), realistic players and director cameras with replays.
- **`EstudioEscenas.html`**: an educational studio. Paste a YouTube link (or use a local video) and it finds the kick by itself and plays the 3D replica in sync next to it. Advanced mode lets you mark the ball or the players on the video and "train" each scene: posture, run-up and kick, ball physics, wall, keeper and celebration.

## Use

- Game: open `TiroLibre.html`.
- Studio with YouTube: run `abrir-estudio.command` (macOS) or `abrir-estudio.bat` (Windows). YouTube refuses to play inside pages opened as `file://` (error 153), so the studio has to be served from `http://127.0.0.1:47321`.

## Build

`node build.mjs` bundles `src/` into both HTML files. It needs `esbuild` and `three` from a `node_modules` folder; see the path at the top of `build.mjs`.

`node tools/bake.mjs` regenerates `src/assets-real.js` from the source FBX avatars and animations.

The full specification for rebuilding the engine is in [`PROMPT_ENGINE.md`](PROMPT_ENGINE.md). Browser tests live in `pruebas/` and run headless with Playwright.

## Credits

- Player avatars: [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox), MIT license.
- Motion capture: animations from Mixamo (Adobe), used under the Mixamo terms.

Educational use. No real club names, crests or player likenesses are reproduced.
