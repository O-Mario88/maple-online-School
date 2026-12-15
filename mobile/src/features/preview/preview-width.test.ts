/**
 * A page that draws its design with PreviewScreen and its real version with Screen must give both the
 * same width: PreviewScreen is wide unless told otherwise, Screen narrow, so a real page left without
 * a width came out narrower than its design. A real page that names its width on purpose (such as a
 * public page's narrow "open it from your link") is left alone.
 */
import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

const APP = join(__dirname, '..', '..', 'app');

function pages(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return pages(path);
    return name.endsWith('.tsx') ? [path] : [];
  });
}

const widthsOf = (source: string, tag: string, fallback: string) =>
  [...source.matchAll(new RegExp(`<${tag}\\b([^>]*)>`, 'g'))].map((m) => /width="(\w+)"/.exec(m[1])?.[1] ?? fallback);

describe('real pages are as wide as their designs', () => {
  it.each(pages(APP).filter((p) => readFileSync(p, 'utf8').includes('<PreviewScreen')))('%s', (path) => {
    const source = readFileSync(path, 'utf8');
    const design = new Set(widthsOf(source, 'PreviewScreen', 'wide'));
    const real = widthsOf(source, 'Screen', 'unset');
    if (design.size !== 1) return; // a page whose designs differ in width says so itself
    const [width] = [...design];
    expect(real.filter((w) => w === 'unset' && width !== 'narrow')).toEqual([]);
  });
});
