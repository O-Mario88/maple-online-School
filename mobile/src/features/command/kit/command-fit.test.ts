/**
 * Maple Command's pages are written with a 28 title and 11.5 to 13 text. The Accounting page, the standard for every
 * page, has a 32 title and 12.5 to 13.5 text. A Command page holds wide tables and three panels to a row, so it is
 * never laid out narrower than a laptop's room: there it is drawn at its written sizes, and on a wider screen it is
 * laid out narrower than its room and drawn larger, up to Accounting's sizes. Its title is 32 on screen either way.
 */
import { CMD_PAGE_SCALE, COMMAND_MIN_LAYOUT, commandFit, titleType } from './command-fit';

describe('how a Command page fits its room', () => {
  it('is drawn at its written sizes on a laptop, 1536 wide less the sidebar and gutters', () => {
    expect(COMMAND_MIN_LAYOUT).toBe(1536 - 232 - 2 * 26);
    expect(commandFit(1252)).toEqual({ layout: 1252, scale: 1 });
  });

  it('grows with a wider screen until its 28 title would be Accounting’s 32', () => {
    expect(commandFit(1340).scale).toBeCloseTo(1340 / 1252, 5);
    expect(28 * commandFit(1636).scale).toBeCloseTo(32, 5);
    expect(commandFit(2400).scale).toBeCloseTo(CMD_PAGE_SCALE, 5);
  });

  it('fills its room exactly', () => {
    for (const room of [1100, 1252, 1500, 2000]) {
      const fit = commandFit(room);
      expect(fit.layout * fit.scale).toBeCloseTo(room, 5);
    }
  });

  it('is drawn smaller in less room than a laptop’s, keeping its columns', () => {
    expect(commandFit(1100)).toEqual({ layout: 1252, scale: 1100 / 1252 });
  });

  it('has no size until the room is measured', () => {
    expect(commandFit(0)).toEqual({ layout: 0, scale: 1 });
  });
});

describe('the title on a page drawn at any scale', () => {
  it.each([1, CMD_PAGE_SCALE, 0.9])('is 32 on screen at scale %p', (scale) => {
    const t = titleType(scale);
    expect(t.fontSize * scale).toBeCloseTo(32, 5);
    expect(t.letterSpacing * scale).toBeCloseTo(-0.6, 5);
    expect(t.lineSize * scale).toBeCloseTo(15.5, 5);
  });
});
