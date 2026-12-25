// GET /lap.svg?v1&maxN=12 (vercel.json sends it here): the moving SVG of a look.
import { readFileSync } from 'node:fs';
import { svgServer } from '../build/served-svg.mjs';

const answer = svgServer(readFileSync(new URL('../index.html', import.meta.url), 'utf8'));

export function GET(request) {
  const { status, headers, body } = answer(new URL(request.url).search);
  return new Response(request.method === 'HEAD' ? null : body, { status, headers });
}
export const HEAD = GET;
