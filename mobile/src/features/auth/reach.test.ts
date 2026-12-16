import { reachStats } from './reach';

describe('reachStats', () => {
  it('shows each count from the API with thousands grouped, and the reach line without a number', () => {
    const stats = reachStats({ learners: 50_412, schools: 8, resources: 1_204 });

    expect(stats.map((s) => [s.label, s.value])).toEqual([
      ['Learners', '50,412'],
      ['Schools', '8'],
      ['Books & Resources', '1,204'],
      ['Across\nUganda & Beyond', undefined],
    ]);
  });

  it('shows the labels without numbers until the counts arrive, never a made-up figure', () => {
    const stats = reachStats(undefined);

    expect(stats.every((s) => s.value === undefined)).toBe(true);
    expect(stats.map((s) => s.label)).toEqual(['Learners', 'Schools', 'Books & Resources', 'Across\nUganda & Beyond']);
  });
});
