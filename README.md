# Phase Shift: Transit Rush

![Phase Shift: Transit Rush cover](docs/cover.png)

A first-person 3D parkour time-trial game set in a futuristic transit network. Shift between two phases, sprint, slide, and wall-jump through four routes.

**[Play on GitHub Pages](https://xiongpc520-hub.github.io/phase-shift-transit-rush/)** · **[Play the free browser build on itch.io](https://xbeeear.itch.io/phase-shift-transit-rush)** · **[Watch the gameplay trailer](https://youtu.be/9ygH8B5j7Lg)**

Current public development build: V6.3 (0.6.3), December 2026. Desktop keyboard and mouse are recommended. This is an independent development project, not a Steam release.

## Features

- Four distinct routes: skyline railways, a night city, phase puzzles, and precision platforming.
- Two phases, six abilities, practice and time-trial modes.
- Local personal records, ghost replays, and sector split timing.
- Graphics and accessibility settings, English and Simplified Chinese localization.
- Procedural 3D environments and sound effects using Three.js and Web Audio.

![Actual game screenshot — Skyline Relay](docs/skyline-relay.jpg)

## Run locally

Requires Node.js 24 (the current development environment), npm, and a WebGL 2-capable desktop browser.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite.

| Key | Action |
| --- | --- |
| WASD / mouse | Move / look |
| Shift | Sprint |
| Space | Jump / wall jump |
| Ctrl or C | Slide |
| Right mouse | Shift phase |
| F | Use ability |
| R / Shift+R | Checkpoint / restart route |
| Esc | Pause |

## Build and test

```sh
npm test
npm run build
npm run preview
```

For a browser build hosted under a subdirectory (including itch.io), use `npm run build -- --base ./`, then package the contents of `dist/` with `index.html` at the archive root. Include the Three.js MIT notice with distributed builds.

Windows x64 packaging is available via `npm run package:win` on Windows with the .NET Framework 4.6.2+ compiler and the required WebView2 SDK download. The Windows build requires the system WebView2 Runtime and WebGL 2. It is unsigned.

## Project structure

- `src/` — gameplay, rendering, world generation, audio, UI, and localization
- `tests/` — automated regression runners
- `desktop/` — Windows WebView2 host
- `scripts/` — build and test tooling
- `docs/` — promotional key art and actual game screenshot

## Development and rights

Created by xbeeear with AI-assisted development, procedural assets, localization, sound effects, and promotional art. The game does not generate AI content at runtime. No open-source license is granted for the game's original code or assets by their public availability here. Third-party components retain their respective licenses (see `licenses/`).

Player data, generated builds, dependencies and local machine caches are intentionally excluded.
