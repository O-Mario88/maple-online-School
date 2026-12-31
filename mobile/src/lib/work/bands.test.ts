import { bandFor, bandRanges, type WorkBand } from './bands';

const bands: readonly WorkBand[] = [
  { min: 80, label: 'A (Excellent)', level: 'Excellent', verdict: 'Excellent work', tone: 'good' },
  { min: 70, label: 'B (Very Good)', level: 'Very Good', verdict: 'Very good work', tone: 'good' },
  { min: 0, label: 'G', level: 'G', verdict: "Let's work on this", tone: 'danger' },
];

it('finds the band a score reaches, as the server does', () => {
  expect(bandFor(bands, 15, 20)?.label).toBe('B (Very Good)');
  expect(bandFor(bands, 79.94, 100)?.label).toBe('B (Very Good)');
  expect(bandFor(bands, 79.95, 100)?.label).toBe('A (Excellent)');
  expect(bandFor(bands, 0, 0)?.label).toBe('G');
  expect(bandFor([], 15, 20)).toBeUndefined();
});

it('says which marks reach each band', () => {
  expect(bandRanges(bands)).toEqual([['Excellent', '80% and above'], ['Very Good', '70% to 79%'], ['G', 'Below 70%']]);
});
