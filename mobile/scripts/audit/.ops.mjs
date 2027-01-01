// node ops.mjs <regex>: lists openapi operations whose path matches, with their summaries.
import { readFileSync } from 'node:fs';
import { load } from 'js-yaml';
const spec = load(readFileSync('../openapi/maple.yaml', 'utf8'));
const re = new RegExp(process.argv[2]);
for (const [p, ops] of Object.entries(spec.paths)) if (re.test(p))
  for (const [m, o] of Object.entries(ops)) if (['get','post','put','patch','delete'].includes(m)) console.log(m.toUpperCase().padEnd(6), p, '-', (o.summary || '').slice(0, 90));
