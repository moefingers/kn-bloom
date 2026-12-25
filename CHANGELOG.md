# Changelog

All notable changes to this project are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed
- **A link names the loop seam in use.** With the most points brought down to 5, the address could still say `seamN=18`.

### Added
- **Up to 96 points,** where the most was 24.
- **Copy the moving SVG's address.** A button under Save moving SVG copies the address that answers with this look.
- **GPU renderer.** The stage is drawn with WebGL2 on the graphics card, the same picture as before. A switch under Stage goes back to the 2D canvas, which also takes over where WebGL2 is missing. Saved files are unchanged.
- **Links that carry a look.** The address keeps up with the settings (`?maxN=12&easing=linear`), so copying it shares the figure on screen. A look opened from a link leaves your stored settings alone until you change something; then it becomes yours. The usual look keeps the plain address.
- **The figure alone.** `view=stage` in a link fills the window with the figure and shows no controls, to embed it or to use it as a wallpaper. `Esc` leads to the whole page.
- **Save moving SVG.** The whole lap in one small file that stays sharp at any size and moves in a web page or an `<img>`, with no script.
- **Save still SVG and Save PNG.** The moment on the stage, as lines to edit or print, or as a picture at the export's size.
- **An SVG at an address.** `https://kn-bloom.recanon.com/lap.svg?maxN=12` answers with the moving SVG of that look, for an `<img>` anywhere. What follows the `?` is what follows it in a look's link.
- **A home of its own.** The page is at https://kn-bloom.recanon.com/. The old address, moefingers.github.io/kn-bloom, forwards there; settings stored in the browser at the old address stay behind.
- **Link previews.** The page has a description, a canonical address and Open Graph tags, so a shared link shows a title and a summary.

## [1.2.0] — 2026-12-23

### Added
- **Pull request check.** A pull request into `shepherd` runs the check, the build and the smoke test, with a read-only token (`.github/workflows/check.yml`).
- **Smoke test.** `pnpm smoke` (`build/smoke.mjs`, zero dependencies) opens the built page in headless Chrome and fails unless its script runs, the console holds no error and the page makes no network request. The deploy and the release run it too.
- **Font licence.** The built page carries the copyright notices and the SIL Open Font License of the two families it embeds, from `build/OFL.txt`. This adds about 4.5 kB (2.5 kB gzipped).
- **Dependabot.** Weekly pull requests for the actions and the npm packages, for releases at least three days old.
- `CLAUDE.md`: the project's ground rules on one page, for coding agents and newcomers.
- **Screen readers.** The stage is announced as an image and the export's progress as a progress bar, and the export's status is read out now and then, not at every frame. Leaving presentation mode puts keyboard focus back on the Presentation button.
- **Reduced motion.** With the system's reduced-motion setting on, the page opens paused on the complete figure with Play in reach, and presentation mode has a Play/Pause button.

### Changed
- The workflows run on Node 26 and pnpm 12, pin every action to a full commit, and give each job only the permissions it needs. A Pages deploy that has started is left to finish.
- The pre-commit hook checks `index.html` as it is staged, not as it is on disk.
- `pnpm dev` listens on 127.0.0.1 only, and doesn't serve `.git` or any other dot-file.
- A setting is stored only once it is changed, so the rest follow the page's defaults. Settings stored by an earlier version stay as they are until Defaults is pressed.
- The stage is drawn only when something changed, so a paused or holding page leaves the graphics card idle. An export's frames render in about a third of the time at 256 px and three quarters at 1080 px.
- An export holds exactly the frames its settings add up to: 736 at the defaults and 60 fps, where it held 761.
- The accent (buttons and focus outlines) keeps the line colour's hue but is lightened until it reads at 4.5:1, so a dark line colour no longer hides the controls.
- The glow is measured in CSS pixels: it reaches as far on a 2× or 3× screen as on a 1× one, where it shrank to half or less.
- The blended chords' glow is one blurred layer where the browser supports canvas filters: 24 points play at about 236 frames a second, where they played at 17. Safari draws it as before.
- An export is the stage's own square, enlarged or reduced: lines, dots, glow and margin keep the proportions seen on screen, where they were fixed pixel sizes that looked heavy at 128 px and thin at 1080 px.
- Presentation mode: the Exit button rests at 55% opacity, where it rested at 25%, and the hint sits in the bottom left corner and reads "Press Esc or tap Exit to leave".
- On phones the header keeps the title and the buttons on one row, with the subtitle on a line of its own below.

### Fixed
- `pnpm build` fails when it embedded no font, or left a font address behind, where it used to write a page without its fonts.
- `pnpm build` refuses remote addresses in single quotes, without quotes and without a protocol (`//host`), and names each one it finds. It used to see only double-quoted `http(s)` ones.
- `pnpm build` escapes `</style` inside the fonts' stylesheet.
- `pnpm check` parses module scripts, which it used to skip.
- `pnpm dev` answers 400 to a malformed address, where it used to crash.
- The commit-msg hook refuses a trailing period, as its message says.
- README: sizes, what loads from the network, which glyphs come from the system font, and the steps of a release.
- On phones and in narrow windows the stage has its full height, presentation mode fills the window, and a control reached with Tab is never left behind the stage.
- The figure no longer blinks out while the window is resized, and a very small or hidden stage no longer stops the animation until a reload.
- An export that fails gives the controls back and says why. A double click starts one export, not two. A cycle of 9,001 frames is refused, as the 9,000-frame cap says.
- Defaults resets every control in Firefox.
- A lap lasts what its settings add up to at every frame rate. It ran up to 39% long, and differently at 30, 60 and 120 fps.
- With rewind and snap back both off, a count left outside the range by Min or Max steps back into it.
- While an export runs, the greyed-out controls can't be worked from the keyboard, so Enter on Defaults no longer reloads the page mid-export.
- A change made just before a reload, or before the tab closes, is kept. Narrowing the point range no longer moves the loop seam for good: the seam and its direction return when the range allows them.
- The point-count overlay reads "1 point" and "1 line".
- A blended chord between opposite hues passes through the hue between them, where it went grey in the middle.
- The title's subscript n is lowercase.

## [1.1.0] — 2026-08-30

### Added
- **Loop seam.** A knob that cuts the loop wherever you like: pick the point count the cycle starts from, and the direction it leaves in. On a 1–7 range a seam of 3 heading down runs 3 → 1 → 7 → 3; heading up it runs 3 → 7 → 1 → 3. The lap is the same length either way — only the cut moves — so exports stay seamless. At the minimum the seam can only head up and at the maximum only down; the barred direction is disabled in the select and the seam is clamped whenever min or max moves.

### Changed
- With rewind off, the end-of-cycle snap now returns to the **seam** rather than always to the minimum, and it fires at whichever end the seam direction runs into — so a descending-only cycle is possible for the first time. The checkbox is relabelled accordingly. With the seam left at its default (the minimum, heading up) the behaviour is unchanged.

## [1.0.0] — 2026-08-29

First tagged release. The app itself predates the repository; this release puts it under version control with a build, a deploy, and a release pipeline.

### Added
- **The app.** A single `index.html`: points materialize on a circle and every pair is chorded — the complete graph Kₙ, growing from K₂ to a configurable ceiling and rewinding (ping-pong) or resetting. Motion controls (move / birth times, min / max points, step and turn pauses, fade, six easings including overshoot and elastic with wobble amplitude and decay), line and point styling with glow, an evenly-spread hue spectrum with blended chords, stage colour and guide circle, presentation mode (`Esc` to exit), point-count and newest-point overlays, and `localStorage` persistence (reads the older `chord-bloom-settings-v2` key once so earlier saves carry over).
- **Animated WebP export.** One seamless cycle rendered offscreen at 30 / 60 / 120 fps and 128–1080 px, frames encoded via `canvas.toBlob`, their `VP8` / `VP8L` / `ALPH` chunks muxed by hand into a looping `VP8X` + `ANIM` + `ANMF` container. Fractional frame durations accumulate so 60 fps stays exact; a 9,000-frame cap and a WebP-encode probe fail early with a plain message.
- **Source link and favicon.** A "Source" link in the header points at this repository so an offline copy can find its origin; a K₄ favicon is inlined as a `data:` URI.
- **Single-file build.** `pnpm build` (`build/build.mjs`, zero dependencies) fetches the Google Fonts stylesheet, keeps the `latin` subset, merges variable-font weight blocks so each file is embedded once, inlines every woff2 as a `data:` URI, drops the `preconnect` hints, and refuses to emit a file that still references any remote resource. Output: `dist/index.html`, ~135 kB raw / ~62 kB gzipped, zero runtime network requests.
- **Syntax gate.** `pnpm check` (`build/check.mjs`) parses every inline `<script>` with `vm.Script`; runs as the husky pre-commit hook (skipped for docs/image-only commits via the shared `.husky/lib/non-code-paths.sh` allowlist) and in both workflows. The commit-msg hook enforces Conventional Commits.
- **Deploy.** Push to `shepherd` builds and deploys `dist/` to GitHub Pages (`.github/workflows/deploy.yml`).
- **Release.** Pushing a `v*.*.*` tag verifies it matches `package.json`, runs the check and build, and creates a GitHub Release with auto-generated notes and the built file attached as `kn-bloom.html` (`.github/workflows/release.yml`). `pnpm release:patch` / `release:minor` / `release:major` cut one in a single command.
- `pnpm dev`: a dependency-free static server (`build/serve.mjs`) for an `http://` origin during development.

### Changed
- Defaults: easing is now **elastic** and move time is **650 ms** (previously ease in-out and 350 ms). The slider, the select, and the engine's `cfg` all agree; *Defaults* restores these.

[Unreleased]: https://github.com/moefingers/kn-bloom/compare/v1.2.0...HEAD
[1.2.0]: https://github.com/moefingers/kn-bloom/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/moefingers/kn-bloom/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/moefingers/kn-bloom/releases/tag/v1.0.0
