import type { components } from '@/lib/api/schema';

/** What a percentage at or above `min` is called, until a higher band begins. The server sends them highest first. */
export type WorkBand = components['schemas']['WorkBand'];

const PERCENT = 100;
const TENTHS = 10;

/** The band a score reaches, read to one decimal as the server reads it; undefined where there are no bands. */
export function bandFor(bands: readonly WorkBand[], score: number, maxScore: number): WorkBand | undefined {
  const percent = maxScore > 0 ? Math.round((PERCENT * TENTHS * score) / maxScore) / TENTHS : 0;
  return bands.find((b) => percent >= b.min) ?? bands[bands.length - 1];
}

/** Each band's name with the marks that reach it, highest first: "70% to 79%". */
export function bandRanges(bands: readonly WorkBand[]): readonly (readonly [string, string])[] {
  return bands.map((b, i) => {
    if (i === 0) return [b.level, `${b.min}% and above`] as const;
    const below = bands[i - 1].min;
    return i === bands.length - 1 ? ([b.level, `Below ${below}%`] as const) : ([b.level, `${b.min}% to ${below - 1}%`] as const);
  });
}
