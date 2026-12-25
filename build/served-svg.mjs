// build/served-svg.mjs — the moving SVG of any look, for a server to answer
// with: lap.svg?maxN=12 is the figure of the page's address ?maxN=12.
//
// The page's own scripts write it (<script id="link">, "lap" and "figure" of
// index.html), so a served file is the file the page saves. api/lap.mjs
// serves it on Vercel, and build/serve.mjs in development. `pnpm check`
// tests it (build/served-test.mjs).

// The square's side in the stage's pixels: it sets how heavy lines, points and
// glow are beside the figure. The picture itself scales to any size.
const SIDE = 800;

const HEADERS = {
  'Content-Type': 'image/svg+xml; charset=utf-8',
  // The server's cache is emptied by each deployment, a browser's is not.
  'Cache-Control': 'public, max-age=86400, s-maxage=31536000',
  // The file loads and runs nothing; opened as a page, it is held to that.
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
  'X-Content-Type-Options': 'nosniff',
  // Any site may show or read it.
  'Access-Control-Allow-Origin': '*',
  'Cross-Origin-Resource-Policy': 'cross-origin',
};

function pageScript(html, id) {
  const body = html.match(new RegExp(`<script id="${id}">([\\s\\S]*?)</script>`))?.[1];
  if (!body) throw new Error(`index.html has no <script id="${id}">, which build/served-svg.mjs runs; give its script that id back`);
  return body;
}

// From the page's html, a function of a request's query that gives { status, headers, body }.
// A query that names no setting is the usual look, as it is on the page.
export function svgServer(html) {
  const scripts = ['link', 'lap', 'figure'].map((id) => pageScript(html, id)).join('\n');
  const { Link, Figure } = new Function(`${scripts}\nreturn { Link, Figure };`)();
  const page = html.match(/<link rel="canonical" href="([^"]+)">/)?.[1];
  if (!page) throw new Error('index.html has no <link rel="canonical">, which a served file names as its source');

  return (query) => {
    const look = Link.read(query)?.c ?? Link.DEFAULTS;
    return { status: 200, headers: HEADERS, body: Figure.moving(look, SIDE, Link.write(page, look, null)) };
  };
}
