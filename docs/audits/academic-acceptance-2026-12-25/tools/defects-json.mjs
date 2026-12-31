// Turns defects.txt (id | title | cause | fix | test | draw yes/no | case ids) into defects.json for the two report tools.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const lines = fs.readFileSync(path.join(HERE, 'defects.txt'), 'utf8').split('\n').filter((l) => l.trim() && !l.startsWith('#'));
const defects = lines.map((l) => {
  const f = l.split('|').map((x) => x.trim());
  if (f.length !== 7) throw new Error(`${f[0]} has ${f.length} fields, not 7`);
  const [id, title, cause, fix, test, draw, cases] = f;
  return { id, title, cause, fix, test, draw: draw === 'yes', cases: cases.split(/[\s,]+/).filter(Boolean) };
});
const ids = new Set(defects.map((d) => d.id));
if (ids.size !== defects.length) throw new Error('two defects share an id');
fs.writeFileSync(path.join(HERE, 'defects.json'), `${JSON.stringify(defects, null, 1)}\n`);
console.log(`${defects.length} defects`);
