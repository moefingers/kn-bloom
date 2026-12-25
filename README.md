# Kₙ Bloom

One HTML file. Open it. It runs.

Points materialize one by one on a circle, and every pair is joined by a chord — the complete graph Kₙ, growing point by point from a minimum you set (K₁ by default) to a maximum of up to K₉₆, then rewinding or resetting. The whole app — canvas renderer, six easings, colour spectrum, presentation mode, animated-WebP exporter, favicon — is one `index.html`. Drop it on any static host or double-click it from disk. No accounts, no backend, no telemetry. (One optional extra has a server: [a look's SVG at an address](#an-svg-at-an-address).)

The built page (the live site, and `kn-bloom.html` on each [release](https://github.com/moefingers/kn-bloom/releases)) has its fonts embedded and makes no network request, so it runs offline. The source `index.html` in this repository loads its two font families from Google Fonts, and falls back to system fonts without a connection.

**Live:** https://kn-bloom.recanon.com/

## At a glance

- **Motion**: move time, birth time, min/max points (1–96), step pause, turn pause, fade, six easings (ease in-out, linear, in, out, overshoot, elastic with wobble amplitude and decay), ping-pong rewind or a snap back to the seam at the end
- **Loop seam**: where the cycle is cut — the count it starts from and the direction it leaves in. Anywhere between min and max, either way; at the minimum only up, at the maximum only down
- **Lines**: thickness, glow, opacity, colour — the line colour is also the UI accent, lightened where it would be too dark to read
- **Points**: size, glow, colour
- **Spectrum**: multi-colour points spread evenly around the hue wheel for the max count (so each point keeps its colour through the whole cycle), global hue rotation, blended chord gradients between neighbouring hues
- **Stage**: background colour, guide-circle opacity, and a switch between the graphics card (WebGL2) and the 2D canvas
- **Export**: one seamless cycle to an animated `.webp` — 30 / 60 / 120 fps, 128–1080 px square, cancelable, progress bar. The file is the stage's own square, enlarged or reduced, so it looks like what is on screen
- **Save**: the whole lap as a moving SVG, or this moment as a still SVG or a PNG (see [SVG files](#svg-files))
- **Presentation mode**: hides the controls so the stage fills the window (it does not switch the browser to full screen); `Esc` or the corner button exits
- **Extras**: show point count, highlight the newest point
- **Persistence**: every control in `localStorage`; *Defaults* clears it
- **Links**: the address carries the look, so copying it shares what is on screen; `view=stage` shows the figure alone (see [Links](#links))
- Responsive (stacks under 760 px with a sticky, frosted stage), respects `prefers-reduced-motion`: no UI transitions, and the page opens paused on the complete figure

## How it works

**Engine** — the lap is a function of time (`<script id="lap">`, the page's first script): given the settings and a moment in milliseconds, `Lap` answers which points there are, where each stands, and how far the newest has faded and grown. It keeps nothing between calls and touches nothing on the page. A lap is a row of steps, `hold → spawn → move` on the way up and `hold → moveback → despawn` on the way down. A single `requestAnimationFrame` loop keeps the clock and the step under way, asks `Lap` for the picture and draws it, so a setting changed mid-step takes hold from where the animation is. Targets for *n* points are `k · 360 / n`; each formation glides its existing points to the new targets while the newest one materializes (or dissolves) with a configurable beat. A cycle is one lap from the seam back to it — back at the seam count, about to head off in the seam direction again, either still travelling that way or turning at an end — which is what the exporter counts and cuts on. The 2D renderer, `draw()`, is plain Canvas 2D at device pixel ratio, with glow via `shadowBlur`.

**GPU renderer** — on by default, with its switch under *Stage*. `<script id="gpu-figure">` draws the same picture with WebGL2 on a canvas under the 2D one, which then holds only the point count. It is for the stage alone: exports and saved files are always drawn by `draw()`. The choice stays in the browser and is no part of a link. Where WebGL2 is missing, or the graphics card is lost, the 2D canvas draws and the panel says so.

**Spectrum** — hue for point *k* is `baseHue + k · 360 / maxN`; a chord between two coloured points is a linear gradient through the shorter arc between their hues (`midHue`), so blends never wrap the long way round the wheel.

**Export** — the cycle's frames are first listed from the settings (at most 9,000), then rendered one by one to an offscreen canvas. Each frame is encoded with `canvas.toBlob('image/webp')`, its `VP8` / `VP8L` / `ALPH` chunks are lifted out of the RIFF container, and the frames are muxed by hand into an animated WebP (`VP8X` + `ANIM` + `ANMF`, infinite loop). Frame durations accumulate fractional milliseconds so 60 fps stays exact across the file. Needs a browser that can *encode* WebP (Chromium); others get a plain message instead of a broken file.

**Persistence** — settings live under `kn-bloom-settings-v2`, with a one-way read of the older `chord-bloom-settings-v2` key so earlier saves carry over.

## Links

The address bar is a link to the look on the stage. Copy it, and whoever opens it sees the same figure:

```
https://kn-bloom.recanon.com/?maxN=12&easing=linear
```

- It names only the settings that differ from the page's defaults, by the names of the controls' `id`s (`bg` for the background): numbers as the sliders have them, opacities in percent, colours as `ff8a3d`, switches as `1` or `0`, `seamDir` as `up` or `down`. The usual look is the plain address. The export's frame rate and size are not part of a look.
- What a link holds is checked against the controls. A number out of range is brought into it; a name or a value the page doesn't know is left out, and the rest still counts.
- The defaults are one table, `DEFAULTS` in `<script id="link">`: what the page opens with and what an address leaves out. Changing one changes the look of addresses that don't name it.
- **Your own settings are safe.** A link's look is shown, not stored. Change any setting and that look becomes yours, stored in place of what you had; until then, the page opened without a link shows your own again.
- The settings are part of the address, so the host sees them when a link is opened. They say what the figure looks like and nothing else.

**The figure alone.** Add `view=stage` for the figure filling the window, with no controls, to embed or to use as a wallpaper:

```html
<iframe src="https://kn-bloom.recanon.com/?maxN=9&view=stage" title="An animated complete graph" width="600" height="600"></iframe>
```

`Esc` leads from there to the whole page. For someone who asks their system for less motion, the figure stands still, complete.

## SVG files

**Save moving SVG** writes one lap as a single file of about 26 kB (3 kB gzipped) at the usual look. It loops as the page does, stays sharp at any size, and holds no script and no address to load from, so it moves in an `<img>` too:

```html
<img src="kn-bloom-lap.svg" alt="The complete graph, growing from 1 to 7 points" width="600">
```

- **How it moves.** At any moment the figure is four numbers: the angle between neighbours, the angle of the newest point, which point that is, and how many points show. The file's stylesheet animates those four, and places each chord from them with `sin()` and `cos()`. The keyframes are read off `Lap`, the function the stage and the export use.
- **What shows it.** A browser with `@property`, `linear()` easings and CSS trigonometry (2024 or later). Photo viewers and drawing programs don't play it; for those, save the still one.
- **Less motion.** Opened by itself, it stands still on the complete figure for someone who asks their system for less motion. In an `<img>` a browser may play it all the same, so give those readers the still file: `<picture><source media="(prefers-reduced-motion: reduce)" srcset="kn-bloom-7-points.svg"><img src="kn-bloom-lap.svg" alt="…"></picture>`.
- **What it leaves out.** The point count and the newest point's mark; the page says so when either is on. Chords in the moving file end square, not round, which shows only on thick lines without points.
- **Speed.** The more points, the more a browser has to place in every frame: on a fast desktop, about 20 frames a second at 24 points, 5 at 48 and 2 at 96. A WebP plays smoothly, but a whole lap of many points can be hundreds of megabytes: raise *Min points* for a shorter one.

**Save still SVG** writes this moment as plain lines and circles, to edit or print. **Save PNG** writes the same frame the WebP export would hold, at the export's size. Each SVG holds a title and, in its `<metadata>`, the link to its look.

### An SVG at an address

The moving SVG of any look is also served, with nothing to save or upload first:

```html
<img src="https://kn-bloom.recanon.com/lap.svg?maxN=12&easing=linear" alt="The complete graph, growing from 1 to 12 points" width="600">
```

- **The address.** Take a look's link and put `lap.svg` before its `?`. `lap.svg` alone is the usual look. *Copy the moving SVG’s address*, under *Save moving SVG*, copies the one for the look on the stage. Settings are checked as a link's are.
- **The file** is the one *Save moving SVG* writes for a stage 800 px wide, so everything above holds for it. The page's own scripts write it (`build/served-svg.mjs`).
- **Where it runs.** A Vercel Function (`api/lap.mjs`, `vercel.json`). It keeps no data, any site may use its files, and the page never calls it. Browsers keep a file for a day.

## Stack

Vanilla HTML, CSS, and JavaScript. WebGL2 and Canvas 2D. No framework, no bundler, no runtime dependencies. The only devDependency is `husky` (git hooks); the build is a Node script.

## Development

```
pnpm install   # installs the git hooks
pnpm dev       # http://127.0.0.1:5173/ — or just open index.html
```

`index.html` is the whole app; edit it and reload. In development it loads its two font families from Google Fonts, exactly as written in the source. `pnpm dev` is a small no-cache static server for when you want an `http://` origin (device emulation, the Network panel); it answers only this machine, and nothing about the app needs it. It serves `/lap.svg` too.

## Build

`pnpm build` emits exactly one file: `dist/index.html` (about 147 kB, 78 kB gzipped). `build/build.mjs`:

1. fetches the Google Fonts stylesheet with a modern Chrome user-agent (so it gets woff2),
2. keeps only the `latin` subset — which covers the UI's letters, `°`, `↑` and `↓`; `●`, `✕` and `→` come from the system font, in the source page too — and cuts the font payload to roughly a quarter,
3. merges the two Space Grotesk weight blocks, which point at the same variable font file, into one `font-weight: 400 500` block so the file is embedded once,
4. embeds every woff2 as a `data:` URI and replaces the `<link>` with an inline `<style>`, with the fonts' licence in a comment above it,
5. drops the `preconnect` hints, and
6. **refuses to write** if no font was embedded, if a font address is left over, or if any tag's `href`, `src`, `srcset`, `poster` or `data` (links to click and the page's canonical address aside), any `url()` or any `@import` still points at another host.

The favicon is already a `data:` URI in the source.

## Fonts

The built page embeds the latin subsets of [Space Grotesk](https://github.com/floriankarsten/space-grotesk) and [IBM Plex Mono](https://github.com/IBM/plex), both under the SIL Open Font License 1.1. Their copyright notices and the licence text are in [`build/OFL.txt`](build/OFL.txt), and the build copies them into the page as a comment. The [MIT licence](LICENSE) covers the rest of the project, not the fonts.

## Verification

Each gate proves one thing; none of them proves the next.

- `pnpm check` (`build/check.mjs`) parses every inline `<script>`, then compares the page's `Lap` with a second, step-by-step working of the lap (`build/lap-reference.mjs`) over whole laps and many settings (`build/lap-test.mjs`). It also writes looks as addresses and reads them back, and reads hostile texts (`build/link-test.mjs`); and it reads the SVG files of several looks, works out their stylesheets and compares them with the same reference (`build/svg-test.mjs`), and checks that an address gives the same file (`build/served-test.mjs`). The pre-commit hook runs it on the staged `index.html`. **Proves:** the JavaScript is syntactically valid, a link keeps its look, an SVG file holds the figure and nothing that runs or loads, and the points stand, fade and grow as the reference says at every moment compared. **Does not prove:** the rest of the page does the right thing. To change the animation on purpose, make the change in both places.
- `pnpm build` **proves:** the fonts are embedded, and no tag or style in the emitted file loads from another host. **Does not prove:** what its script does.
- `pnpm smoke` (`build/smoke.mjs`) opens `dist/index.html` from disk in headless Chrome, found through `CHROME_PATH` or in the usual places. **Proves:** the script runs, each Save button makes a file, the copy button names the address, the GPU renderer's picture is the 2D canvas's at one moment of the usual look, the console holds no error, and the page makes no network request. **Does not prove:** it looks right. Without Chrome it is skipped, except in CI, where it fails.
- Whether the animation, export, and presentation mode behave is settled only by opening `dist/index.html` in a browser — via `file://`, with DevTools' Network tab showing nothing but `data:` URIs — and watching it. Do that before cutting a release.

There is no ESLint and no test runner; these are deliberately the smallest gates that stop a broken file from shipping, not a substitute for looking at it. A pull request into `shepherd` runs all three (`.github/workflows/check.yml`).

## Deployment

A push to `shepherd` deploys https://kn-bloom.recanon.com/ on Vercel (`vercel.json`): the check, the build, and the function that answers `/lap.svg`. A pull request gets a preview of its own.
https://moefingers.github.io/kn-bloom/ forwards there. It is one small page, `pages/index.html`, on GitHub Pages (`.github/workflows/deploy.yml`, run when that page changes). The Pages source must be set to **GitHub Actions** in the repository settings.

The husky hooks check each commit: pre-commit runs the check on the staged page (skipped when only docs, images or hooks are staged — see `.husky/lib/non-code-paths.sh`), and commit-msg enforces [Conventional Commits](https://www.conventionalcommits.org/).

## Releasing

Releases follow [SemVer](https://semver.org/) and are cut by pushing a `vX.Y.Z` tag. The release workflow (`.github/workflows/release.yml`) verifies the tag matches `package.json`, runs the check, the build and the smoke test, and creates a GitHub Release with auto-generated notes and the built file attached as `kn-bloom.html`. Vercel deploys the page separately, from the same `shepherd` push.

To cut a release:

1. On an up-to-date `shepherd`, look at `dist/index.html` in a browser (see [Verification](#verification)).
2. Close the `[Unreleased]` section of [CHANGELOG.md](CHANGELOG.md): put `## [X.Y.Z] — YYYY-MM-DD` under the `## [Unreleased]` heading, so the entries fall under the new version and `[Unreleased]` is empty.
3. Update the compare links at the foot of the file: `[Unreleased]` compares `vX.Y.Z...HEAD`, and a new `[X.Y.Z]` line compares the previous tag with `vX.Y.Z`.
4. Commit that as `docs(changelog): close the X.Y.Z section`.
5. Run the script for the size of the change:

```
pnpm release:patch   # 1.0.0 → 1.0.1
pnpm release:minor   # 1.0.0 → 1.1.0
pnpm release:major   # 1.0.0 → 2.0.0
```

Each script runs `pnpm version <bump>`, which bumps `package.json`, creates a `chore(release): vX.Y.Z` commit, and tags it. Then `git push --follow-tags` ships the commit to `shepherd` and the tag to origin, triggering both the Vercel deployment and the release workflow.

After the workflow finishes, edit the release on github.com if you want to add prose above the auto-generated commit list.

If a tag push produces no Release run, delete and re-push the tag: `git push origin :refs/tags/vX.Y.Z && git push origin vX.Y.Z`.

## License

[MIT](LICENSE). The embedded fonts keep their own: see [Fonts](#fonts).
