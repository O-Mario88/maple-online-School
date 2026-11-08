import { decodeSample, encodeSample } from './codec';

/** Jest stands in a bundled image as `{ testUri }`; the exporter names it by its path in the project. */
const assetPath = (v: object) => ('testUri' in v && typeof v.testUri === 'string' ? v.testUri.replace(/^(\.\.\/)+/, '') : null);

describe('encodeSample', () => {
  it('names images by their path, so the database can store them', () => {
    const { value } = encodeSample({ hero: { testUri: '../../../src/mock/images/lib-hero2.jpg' } }, assetPath);
    expect(value).toEqual({ hero: { $asset: 'src/mock/images/lib-hero2.jpg' } });
  });

  it('keeps maps, dates and patterns, which JSON alone would lose', () => {
    const { value } = encodeSample({ m: new Map([['a', 1]]), d: new Date('2026-11-07T00:00:00Z'), r: /fraction/i }, assetPath);
    expect(value).toEqual({ m: { $map: [['a', 1]] }, d: { $date: '2026-11-07T00:00:00.000Z' }, r: { $regexp: ['fraction', 'i'] } });
  });

  it('leaves out functions (the fake API’s helpers) and says which', () => {
    const { value, dropped } = encodeSample({ shared: { mockApiFetch: () => null, plans: [1] } }, assetPath);
    expect(value).toEqual({ shared: { plans: [1] } });
    expect(dropped).toEqual(['shared.mockApiFetch']);
  });

  it('lists every image once', () => {
    const img = { testUri: '../src/mock/images/a.png' };
    expect(encodeSample({ a: img, b: [img, { testUri: '../assets/images/b.png' }] }, assetPath).assets).toEqual(['src/mock/images/a.png', 'assets/images/b.png']);
  });
});

describe('decodeSample', () => {
  const asset = (path: string) => ({ uri: `http://api/${path}` });

  it('turns everything back into what the pages draw', () => {
    const out = decodeSample({ m: { $map: [[{ $asset: 'x.png' }, 'icon']] }, d: { $date: '2026-11-07T00:00:00.000Z' }, r: { $regexp: ['fraction', 'i'] }, list: [{ $asset: 'x.png' }] }, asset) as {
      m: Map<unknown, string>;
      d: Date;
      r: RegExp;
      list: unknown[];
    };
    expect(out.d).toEqual(new Date('2026-11-07T00:00:00Z'));
    expect(out.r.test('Fractions')).toBe(true);
    expect(out.list[0]).toEqual({ uri: 'http://api/x.png' });
    // One image is one object, so lookups by image (the icon-art map) still find it.
    expect(out.m.get(out.list[0])).toBe('icon');
  });

  it('round-trips plain data unchanged', () => {
    const data = { a: [1, 'two', true, null], b: { c: { d: 'e' } } };
    expect(decodeSample(encodeSample(data, assetPath).value, asset)).toEqual(data);
  });
});
