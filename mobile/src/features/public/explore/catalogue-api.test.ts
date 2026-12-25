import type { components } from '@/lib/api/schema';

import { entriesFromApi, facetsFor } from './catalogue-api';

type Item = components['schemas']['CatalogueItem'];

const item = (id: number, extra: Partial<Item> = {}): Item => ({
  id,
  slug: `item-${id}`,
  kind: 'course',
  title: `Item ${id}`,
  board: 'UNEB',
  country: 'Uganda',
  level: 'Primary',
  subject: 'Mathematics',
  teacher: 'Mr. Kato',
  teacher_photo_url: null,
  photo_url: null,
  meta: 'UNEB • P7',
  tint: '#223A58',
  price_ugx: 0,
  was_ugx: null,
  popularity: 0,
  rating: 0,
  reviews: 0,
  has_page: true,
  curriculum: 'Uganda CBC',
  ...extra,
});

describe('Explore from the API', () => {
  it('marks the items that have no course page yet, so their cards do not open', () => {
    const [withPage, without] = entriesFromApi([item(1), item(2, { has_page: false })], 'http://api.test');
    expect(withPage.hasPage).toBe(true);
    expect(without.hasPage).toBe(false);
  });

  it("draws each item as the design's card, with pictures served by the API", () => {
    const [e] = entriesFromApi(
      [item(1, { photo_url: '/api/v1/site/assets/explore/a.jpg', teacher_photo_url: '/api/v1/site/assets/explore/f.png', price_ugx: 120000, was_ugx: 160000, rating: 4.7, reviews: 3, popularity: 9 })],
      'http://api.test',
    );
    expect(e).toMatchObject({
      id: 'item-1',
      kind: 'course',
      title: 'Item 1',
      teacher: 'Mr. Kato',
      photo: { uri: 'http://api.test/api/v1/site/assets/explore/a.jpg' },
      face: { uri: 'http://api.test/api/v1/site/assets/explore/f.png' },
      priceUGX: 120000,
      wasUGX: 160000,
      rating: 4.7,
      reviews: 3,
      popularity: 9,
      meta: 'UNEB • P7',
      tint: '#223A58',
    });
  });

  it('leaves out pictures and an old price the item has not got', () => {
    const [e] = entriesFromApi([item(2)], 'http://api.test');
    expect(e.photo).toBeUndefined();
    expect(e.face).toBeUndefined();
    expect(e.wasUGX).toBeUndefined();
  });

  it("counts the sidebar's figures from the catalogue itself", () => {
    const f = facetsFor(entriesFromApi([item(1), item(2), item(3, { kind: 'live' })], 'http://api.test'));
    expect(f.total).toBe(3);
    expect(f.kinds.find((k) => k.value === 'course')?.count).toBe(2);
    expect(f.kinds.find((k) => k.value === 'live')?.count).toBe(1);
    expect(f.kinds.find((k) => k.value === 'paper')?.count).toBe(0);
    expect(f.boards.map((b) => b.value)).toContain('UNEB');
  });

  it('adds what Maple had before its records began to each kind and the total (D-14)', () => {
    const f = facetsFor(entriesFromApi([item(1), item(2), item(3, { kind: 'live' })], 'http://api.test'), { course: 1228, paper: 980 });
    expect(f.total).toBe(3 + 1228 + 980);
    expect(f.kinds.find((k) => k.value === 'course')?.count).toBe(1230);
    expect(f.kinds.find((k) => k.value === 'live')?.count).toBe(1);
    expect(f.kinds.find((k) => k.value === 'paper')?.count).toBe(980);
  });

  it('offers no blank board or level in the sidebar', () => {
    const f = facetsFor(entriesFromApi([item(1), item(2, { board: '', level: '' })], 'http://api.test'));
    expect(f.boards.map((b) => b.value)).toEqual(['UNEB']);
    expect(f.levels.map((l) => l.value)).toEqual(['Primary']);
  });
});
