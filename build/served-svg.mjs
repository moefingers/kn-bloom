// build/served-svg.mjs — the moving SVG of any look, for a server to answer
// with: lap.svg?v1&maxN=12 is the figure of the link #v1&maxN=12.
//
// The page's own scripts write it (<script id="link">, "lap" and "figure" of
// index.html), so a served file is the file the page saves. api/lap.mjs
// serves it on Vercel, and build/serve.mjs in development. `pnpm check`
// tests it (build/served-test.mjs).

// The square's side in the stage's pixels: it sets how heavy lines, points and
// glow are beside the figure. The picture itself scales to any size.
const SIDE = 800;

const FILE_HEADERS = {
  'Content-Type': 'image/svg+xml; charset=utf-8',
  // The server's cache is emptied by each deployment, a browser's is not.
  'Cache-Control': 'public, max-age=86400, s-maxage=31536000',
  // The file loads and runs nothing; opened as a page, it is held to that.
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
};
const REFUSAL_HEADERS = { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' };
// Any site may show or read an answer.
const SHARED_HEADERS = { 'X-Content-Type-Options': 'nosniff', 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin' };

function pageScript(html, id) {
  const body = html.match(new RegExp(`<script id="${id}">([\\s\\S]*?)</script>`))?.[1];
  if (!body) throw new Error(`index.html has no <script id="${id}">, which build/served-svg.mjs runs; give its script that id back`);
  return body;
}

// From the page's html, a function of a request's query that gives { status, headers, body }.
export function svgServer(html) {
  const scripts = ['link', 'lap', 'figure'].map((id) => pageScript(html, id)).join('\n');
  const { Link, Figure } = new Function(`${scripts}\nreturn { Link, Figure };`)();
  const page = html.match(/<link rel="canonical" href="([^"]+)">/)?.[1];
  if (!page) throw new Error('index.html has no <link rel="canonical">, which a served file names as its source');

  return (query) => {
    // Some clients and servers write a bare v1 as "v1=".
    const text = query.replace(/^\?/, '').replace(/^v1=(?=&|$)/, 'v1') || 'v1';
    const link = Link.read(text);
    if (!link) {
      const body = `This address needs its look to start with v1, as in lap.svg?v1&maxN=12. Make a look at ${page} and copy what follows the # in its address.\n`;
      return { status: 400, headers: { ...REFUSAL_HEADERS, ...SHARED_HEADERS }, body };
    }
    const source = `${page}#${Link.write(link.c, Link.V1, null) || 'v1'}`;
    return { status: 200, headers: { ...FILE_HEADERS, ...SHARED_HEADERS }, body: Figure.moving(link.c, SIDE, source) };
  };
}
