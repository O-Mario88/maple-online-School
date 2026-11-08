import { domIconAttributes, shapeAttributes } from './svg-attributes';

describe('Lucide icons drawn as DOM svg on the web', () => {
  it('draws on the 24px grid, outlined in the given colour, at the given size and stroke', () => {
    expect(domIconAttributes({ size: 20, color: '#2D4A6E', strokeWidth: 1.85 })).toEqual({
      xmlns: 'http://www.w3.org/2000/svg',
      width: 20,
      height: 20,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: '#2D4A6E',
      strokeWidth: 1.85,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    });
  });

  it('fills a solid glyph with the colour it is given', () => {
    expect(domIconAttributes({ fill: '#000' }).fill).toBe('#000');
  });

  it('falls back to Lucide defaults: 24px, 2px stroke, current text colour', () => {
    const a = domIconAttributes({});
    expect([a.width, a.strokeWidth, a.stroke]).toEqual([24, 2, 'currentColor']);
  });

  it('passes shape attributes through without the React key', () => {
    expect(shapeAttributes({ d: 'M0 0h24', key: 'abc' })).toEqual({ d: 'M0 0h24' });
  });
});
