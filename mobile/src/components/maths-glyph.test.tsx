import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';

import { MATHS_SHAPES } from './maths-glyph-shapes';
import { MathsGlyph as WebMathsGlyph } from './maths-glyph.web';

describe('the Mathematics glyph on the web', () => {
  it('is a plain DOM svg on the 24 grid at the size, colour and stroke it is given', () => {
    const html = renderToStaticMarkup(<WebMathsGlyph size={20} color="#2D4A6E" strokeWidth={1.85} aria-hidden />);
    expect(html.startsWith('<svg')).toBe(true);
    expect(html).toContain('viewBox="0 0 24 24"');
    expect(html).toContain('width="20"');
    expect(html).toContain('stroke="#2D4A6E"');
    expect(html).toContain('stroke-width="1.85"');
    expect(html).toContain('fill="none"');
    expect(html).toContain('aria-hidden="true"');
  });

  it('draws the square and every stroke of the four operations', () => {
    const html = renderToStaticMarkup(<WebMathsGlyph />);
    expect(MATHS_SHAPES.map(([tag]) => tag)).toEqual(['rect', 'path', 'path']);
    expect((html.match(/<rect /g) ?? []).length).toBe(1);
    expect((html.match(/<path /g) ?? []).length).toBe(2);
    for (const [, attrs] of MATHS_SHAPES) {
      if (attrs.d) expect(html).toContain(`d="${attrs.d}"`);
    }
  });

  // Every page loads the icon set, so a web glyph that drew through react-native-svg would put that whole library
  // on the first load of every page (15 KB gzipped). npm run check:bundle weighs the result.
  it('keeps react-native-svg off the web build', () => {
    const source = readFileSync(join(__dirname, 'maths-glyph.web.tsx'), 'utf8');
    expect(source).not.toContain('react-native-svg');
  });
});
