import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { canOpen } from '@/lib/access/roles';

import { subjectLibrary } from './class-spaces/class-spaces-data';

const teacher = { portals: ['teacher' as const], schoolRoles: ['subject_teacher'], institution: false, seesFinances: false };

/** The teacher pages' own source files, without tests. */
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe('links on the teacher’s pages', () => {
  test('a class’s subject resources open in the Library on that subject, which a teacher may use', () => {
    expect(subjectLibrary('Religious Education')).toBe('/learn/library?subject=Religious%20Education');
    expect(canOpen(subjectLibrary('Mathematics'), teacher)).toBe(true);
  });

  test('none leads to a learner’s page that a teacher can’t open', () => {
    const closed = sources(__dirname).flatMap((path) => {
      const text = readFileSync(path, 'utf8');
      const links = [...text.matchAll(/['"`](\/learn\/[^'"`$?]*)/g)].map((m) => m[1]);
      const pages = text.includes('subjectHrefFor(') ? [...links, '/learn/subjects'] : links;
      return pages.filter((href) => !canOpen(href, teacher)).map((href) => `${path.slice(__dirname.length + 1)}: ${href}`);
    });
    expect(closed).toEqual([]);
  });
});
