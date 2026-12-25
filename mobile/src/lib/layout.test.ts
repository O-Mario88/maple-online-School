import { gridColumns, initials, isNarrowPhone, PAGE_CONTENT_MAX_WIDTH, PAGE_GUTTER, PAGE_MAX_WIDTH, pageContentWidth, pageWidth, refFit } from './layout';

describe('gridColumns', () => {
  it('fits as many equal columns as the minimum width allows', () => {
    expect(gridColumns(1000, 170, 16, 4)).toBe(4);
    expect(gridColumns(700, 170, 16, 4)).toBe(3);
    expect(gridColumns(360, 170, 16, 4)).toBe(2);
  });

  it('never makes more columns than items, nor fewer than one', () => {
    expect(gridColumns(1000, 170, 16, 2)).toBe(2);
    expect(gridColumns(100, 320, 16, 3)).toBe(1);
    expect(gridColumns(0, 170, 16, 4)).toBe(1);
  });
});

describe('initials', () => {
  it('takes the first and last names', () => {
    expect(initials('Head Teacher Adongo')).toBe('HA');
    expect(initials('amina')).toBe('A');
    expect(initials('   ')).toBe('?');
  });
});

describe('page width', () => {
  test('wide web pages stop at one centred width, with the gutter on each side', () => {
    // 1400 of content and the Accounting page's 26 gutter on each side.
    expect(PAGE_GUTTER).toBe(26);
    expect(PAGE_MAX_WIDTH).toBe(1452);
    expect(pageWidth(2000)).toBe(1452);
    expect(pageWidth(1452)).toBe(1452);
    expect(pageWidth(1200)).toBe(1200);
    expect(pageWidth(0)).toBe(0);
  });
});

describe('page content width', () => {
  test("a page's content spans the top bar's row: the page width less the gutter on each side", () => {
    expect(PAGE_CONTENT_MAX_WIDTH).toBe(1400);
    expect(pageContentWidth(1920)).toBe(1400);
    expect(pageContentWidth(1452)).toBe(1400);
    expect(pageContentWidth(1280)).toBe(1228);
    expect(pageContentWidth(1024)).toBe(972);
  });

  test('never below nothing', () => {
    expect(pageContentWidth(30)).toBe(0);
  });
});

describe('fitting a reference to the content width', () => {
  test("its own side margins are trimmed, so what is inside them spans the width", () => {
    // A 1150px reference with 12px margins, fitted to 1400px: its 1126px inside fill the 1400.
    const fit = refFit(1400, 1150, { left: 12, right: 12 });
    expect(fit.scale).toBeCloseTo(1400 / 1126);
    expect(fit.shift).toBeCloseTo((-12 * 1400) / 1126);
  });

  test('with no margins it just scales', () => {
    expect(refFit(1232, 1150)).toEqual({ scale: 1232 / 1150, shift: 0 });
  });
});

describe('narrow phones', () => {
  test('a 320px or 350px phone is narrow; a 360px or wider one is not', () => {
    expect(isNarrowPhone(320)).toBe(true);
    expect(isNarrowPhone(359)).toBe(true);
    expect(isNarrowPhone(360)).toBe(false);
    expect(isNarrowPhone(390)).toBe(false);
  });
});
