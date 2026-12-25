// build/served-test.mjs — hold the served SVG (build/served-svg.mjs) to its
// promises. `pnpm check` runs it.
//
//   1. An address gives the file the page saves for the same link.
//   2. Every way a client may write that address gives the same file.
//   3. Whatever the query, the answer is a look's file, and nothing else of
//      the query stands in it.
//
// What the file itself holds is svg-test.mjs's to prove, and that the host
// sends the address here is seen on the host.

import { svgServer } from './served-svg.mjs';

// Queries that mean one look, by what the page's own address has after its path.
const SAME = [
  ['', ['', '?', '?maxN=7', '?nonsense=1', '?3']],
  ['?maxN=12&easing=linear', ['?maxN=12&easing=linear', '?maxN%3D12%26easing%3Dlinear', '?easing=linear&maxN=12', '?maxN=12&easing=linear&view=stage', '?nonsense=1&maxN=12&easing=linear']],
  ['?multiOn=0&bg=140a07&maxN=3', ['?maxN=3&bg=140a07&multiOn=0', '?maxN=3&bg=%23140A07&multiOn=0']],
  ['?maxN=96', ['?maxN=96', '?maxN=9999']],
];
const HOSTILE = [
  '?bg="/><script>alert(1)</script>', '?bg=%22%2F%3E%3Cscript%3Ealert(1)%3C/script%3E', '?maxN=]]></style><script>alert(1)</script>',
  '?__proto__=alert&constructor=alert', '?%', '?alert=%E0%A4%A', `?${'alert&'.repeat(5000)}`, '?<script>alert(1)</script>',
];

// Test the answers for the page html. Returns { error } or { summary }.
export function testServed(html) {
  const wrong = (message) => ({ error: `a served SVG is wrong: ${message}.\n  Look in build/served-svg.mjs; build/served-test.mjs says what it promises.` });
  try {
    const answer = svgServer(html);
    const page = html.match(/<link rel="canonical" href="([^"]+)">/)[1];
    const scripts = ['link', 'lap', 'figure'].map((id) => html.match(new RegExp(`<script id="${id}">([\\s\\S]*?)</script>`))[1]);
    const { Link, Figure } = new Function(`${scripts.join('\n')}\nreturn { Link, Figure };`)();
    let count = 0;
    for (const [link, queries] of SAME) {
      const look = link ? Link.read(link).c : Link.DEFAULTS;
      const saved = Figure.moving(look, 800, Link.write(page, look, null));
      for (const query of queries) {
        const { status, headers, body } = answer(query);
        if (status !== 200 || !headers['Content-Type'].startsWith('image/svg+xml')) return wrong(`lap.svg${query} answers ${status}, ${headers['Content-Type']}`);
        if (body !== saved) return wrong(`lap.svg${query} is not the file the page saves at ${page}${link}`);
        count += 1;
      }
    }
    for (const query of HOSTILE) {
      if (/alert|<script/.test(answer(query).body)) return wrong(`the answer to ${JSON.stringify(query.slice(0, 80))} holds text of the query`);
    }
    return { summary: `${count} addresses give the SVG the page saves, and ${HOSTILE.length} hostile ones do no harm` };
  } catch (err) {
    return { error: `the served SVG's test stopped: ${err.stack ?? err}` };
  }
}
