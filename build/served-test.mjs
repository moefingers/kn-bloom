// build/served-test.mjs — hold the served SVG (build/served-svg.mjs) to its
// promises. `pnpm check` runs it.
//
//   1. An address gives the file the page saves for the same link.
//   2. Every way a client may write that address gives the same file.
//   3. Whatever the query, the answer is a look's file or a refusal in plain
//      text, and nothing of the query stands in it.
//
// What the file itself holds is svg-test.mjs's to prove, and that the host
// sends the address here is seen on the host.

import { svgServer } from './served-svg.mjs';

// Queries that mean one look, by the link they stand for.
const SAME = [
  ['v1', ['', '?', '?v1', '?v1=', '?v1&', '?v1&maxN=7', '?v1&nonsense=1']],
  ['v1&maxN=12&easing=linear', ['?v1&maxN=12&easing=linear', '?v1=&maxN=12&easing=linear', '?v1%26maxN%3D12%26easing%3Dlinear', '?v1&easing=linear&maxN=12', '?v1&maxN=12&easing=linear&view=stage']],
  ['v1&maxN=3&bg=140a07&multiOn=0', ['?v1&maxN=3&bg=140a07&multiOn=0', '?v1&maxN=3&bg=%23140A07&multiOn=0']],
  ['v1&maxN=24', ['?v1&maxN=24', '?v1&maxN=9999']],
];
const REFUSED = ['?maxN=12', '?v2&maxN=12', '?V1', '?v1x', '?=v1', '?v1=1&maxN=12'];
const HOSTILE = [
  '?v1&bg="/><script>alert(1)</script>', '?v1&bg=%22%2F%3E%3Cscript%3Ealert(1)%3C/script%3E', '?v1&maxN=]]></style><script>alert(1)</script>',
  '?v1&__proto__=alert&constructor=alert', '?v1&%', '?v1&alert=%E0%A4%A', `?v1&${'alert&'.repeat(5000)}`, '?<script>alert(1)</script>',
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
      const look = Link.read(link).c;
      const saved = Figure.moving(look, 800, `${page}#${Link.write(look, Link.V1, null) || 'v1'}`);
      for (const query of queries) {
        const { status, headers, body } = answer(query);
        if (status !== 200 || !headers['Content-Type'].startsWith('image/svg+xml')) return wrong(`lap.svg${query} answers ${status}, ${headers['Content-Type']}`);
        if (body !== saved) return wrong(`lap.svg${query} is not the file the page saves for #${link}`);
        count += 1;
      }
    }
    for (const query of REFUSED) {
      const { status, headers } = answer(query);
      if (status !== 400 || !headers['Content-Type'].startsWith('text/plain')) return wrong(`lap.svg${query} answers ${status}, ${headers['Content-Type']}, and is no v1 look`);
    }
    for (const query of HOSTILE) {
      if (/alert|<script/.test(answer(query).body)) return wrong(`the answer to ${JSON.stringify(query.slice(0, 80))} holds text of the query`);
    }
    return { summary: `${count} addresses give the SVG the page saves, and ${REFUSED.length + HOSTILE.length} bad ones do no harm` };
  } catch (err) {
    return { error: `the served SVG's test stopped: ${err.stack ?? err}` };
  }
}
