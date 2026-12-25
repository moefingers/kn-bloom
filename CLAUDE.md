# Kₙ Bloom

One `index.html` that draws an animated complete graph on a canvas, with an animated-WebP exporter.
A small Node build embeds its fonts into `dist/index.html`, which Vercel serves at https://kn-bloom.recanon.com/. The old address on GitHub Pages only forwards there (`pages/index.html`). The README has the details.

## Rules
- The app is one `index.html` and stays one: no framework, no bundler, no dependency in the page.
- Styles are plain CSS with custom properties, in the page's own `<style>`. No Tailwind.
- It must work opened from disk (`file://`), and the built page makes no network request.
- A push to `shepherd` deploys the public site. Work on a branch, open a pull request, and merge once its `check` is green.
- Commit messages are Conventional Commits with no trailing period; the commit-msg hook checks.
- How the points move lives twice: in `<script id="lap">` of `index.html`, and in `build/lap-reference.mjs`, which `pnpm check` holds it to. Change both, each written on its own.
- The moving SVG takes its motion from `Lap` alone (`<script id="figure">`): never work the lap out a second time there. A new way of moving that its four numbers can't say needs a change there too, and `pnpm check` shows it.
- The stage has two renderers: `draw()`, which also draws every saved picture, and `<script id="gpu-figure">` (WebGL2, on by default). A change to how the figure looks goes in both; `pnpm smoke` compares one moment of the usual look only.
- `lap.svg?maxN=12` (`api/lap.mjs`, `build/served-svg.mjs`) serves the page's own moving SVG, on Vercel. The `link`, `lap` and `figure` scripts therefore run without a page.
- A look's address is its settings as a query (`?maxN=12&easing=linear`), with no version and no older form read. A new setting joins `DEFAULTS` of `<script id="link">`, the one table of defaults, and a slider's new range goes into its `NUMBERS` too.
- After changing the page, look at it in a browser, in a wide window and in a narrow one (under 760 px).
- Docs and comments say what is true now. CHANGELOG.md keeps the history: add a line under `[Unreleased]`.

## Commands
- `pnpm dev`: serve the source page at http://127.0.0.1:5173/
- `pnpm check`: every inline script parses, the lap matches its reference, links keep their look, and SVG files hold the figure and nothing else
- `pnpm build`: write `dist/index.html`
- `pnpm smoke`: run the built page in headless Chrome

## Staying current
Dependabot proposes the actions and npm packages weekly. By hand: pnpm (`packageManager`), and Node in `.github/workflows/`.
