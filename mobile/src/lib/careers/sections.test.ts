import { COMPASS_SECTIONS, LIVE_COMPASS_SECTIONS } from './sections';

describe('Career Compass sections', () => {
  test('every build shows every section of the design, each served by the API', () => {
    expect(LIVE_COMPASS_SECTIONS.map((s) => s.key)).toEqual(COMPASS_SECTIONS.map((s) => s.key));
    expect(LIVE_COMPASS_SECTIONS.map((s) => s.key)).toEqual(expect.arrayContaining(['programs', 'applications', 'communities']));
  });
});
