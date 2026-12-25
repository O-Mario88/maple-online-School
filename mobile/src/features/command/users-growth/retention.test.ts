import { cohortName, cohortPick, cohortPicks, cohortRange, cohortShort, curvePath, cutFilters, cutQuery, isNarrowed, knownReasons, namedPoints, netText, points, shareAxis, START_CUT } from './retention';

const cohort = (start: string, end: string) => ({ start, end, size: 10, kept: [] });

describe('Retention’s words and scales', () => {
  it('names a cohort by its first day, or by its month', () => {
    const c = cohort('2024-12-02', '2024-12-08');
    expect([cohortName(c, 'week'), cohortShort(c, 'week'), cohortName(c, 'month'), cohortShort(c, 'month')]).toEqual(['Dec 2, 2024', '2 Dec', 'Dec 2024', 'Dec']);
    expect(cohortRange([cohort('2024-12-26', '2025-01-01'), c])).toBe('Dec 2, 2024 – Jan 1, 2025');
    expect(cohortRange([])).toBe('No dates yet');
  });

  it('asks the API only for what was chosen', () => {
    expect(cutQuery(START_CUT)).toEqual({ role: undefined, region: undefined, context: undefined, source: undefined, plan: undefined, basis: 'signup', by: 'week', span: 'reached' });
    expect(cutQuery({ ...START_CUT, country: 'KE', plan: 'trial' })).toMatchObject({ region: 'KE', plan: 'trial' });
    expect([isNarrowed(START_CUT), isNarrowed({ ...START_CUT, basis: 'paid' }), isNarrowed({ ...START_CUT, source: 'direct' })]).toEqual([false, false, true]);
    expect(cutFilters(['KE'])[1].options).toEqual([{ key: 'KE', label: 'Kenya' }]);
  });

  it('chooses what cohorts are counted from and which to show in one menu', () => {
    expect(cohortPicks('month').map((p) => p.label)).toEqual(['By signup date', 'By first completed lesson', 'By first paid subscription', 'Months that reached day 30', 'Newest months', 'Every month on record']);
    expect([cohortPick('paid'), cohortPick('all')]).toEqual([{ basis: 'paid' }, { span: 'all' }]);
  });

  it('writes growth and changes with their sign', () => {
    expect([netText(2430), netText(-64), netText(0)]).toEqual(['+2,430', '−64', '0']);
    expect([points(6), points(-3), points(null)]).toEqual(['+6 pp', '−3 pp', '']);
  });

  it('lists the reasons it knows, the commonest first', () => {
    const r = knownReasons([{ key: 'access', people: 9, pct: 9 }, { key: '', people: 50, pct: 50 }, { key: 'class', people: 41, pct: 41 }]);
    expect(r.map((x) => x.key)).toEqual(['class', 'access']);
  });

  it('starts a percentage axis near the lowest figure', () => {
    expect(shareAxis([45, 52], 5, 20)).toEqual({ low: 40, high: 60, ticks: [40, 45, 50, 55, 60] });
    expect(shareAxis([49, 55], 5, 20)).toMatchObject({ low: 40, high: 60 });
    expect(shareAxis([82, 84, 86, 87], 10, 40)).toEqual({ low: 60, high: 100, ticks: [60, 70, 80, 90, 100] });
    expect(shareAxis([100], 5, 20).high).toBe(100);
    const wide = shareAxis([33, 100], 5, 20);
    expect(wide.low).toBeLessThanOrEqual(32);
    expect(wide.ticks.length).toBeLessThanOrEqual(7);
    expect(shareAxis([], 5, 20)).toMatchObject({ low: 0, high: 100 });
  });

  it('names about eight days along an axis, always the last', () => {
    expect(namedPoints(29, 8)).toEqual([0, 4, 8, 12, 16, 20, 24, 28]);
    expect(namedPoints(27, 8).at(-1)).toBe(26);
    expect(namedPoints(1, 8)).toEqual([0]);
  });

  it('draws a curve through its points', () => {
    expect(curvePath([0, 30, 60], [10, 40, 40])).toBe('M0.0,10.0 C10.0,20.0 20.0,40.0 30.0,40.0 C40.0,40.0 50.0,40.0 60.0,40.0');
    expect(curvePath([], [])).toBe('');
  });
});
