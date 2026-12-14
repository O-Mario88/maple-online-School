import { pickTerm, termProblem } from './timetable-week';
import type { Term } from './types';

const term = (id: number, start: string, active = false): Term => ({
  id,
  institution: 1,
  name: `Term ${id}`,
  start_date: start,
  end_date: '2027-12-01',
  is_active: active,
});

describe('pickTerm', () => {
  it('prefers the active term', () => {
    expect(pickTerm([term(1, '2027-01-10'), term(2, '2026-09-01', true)])?.id).toBe(2);
  });

  it('otherwise takes the term that starts last', () => {
    expect(pickTerm([term(1, '2026-01-10'), term(2, '2027-02-01'), term(3, '2026-09-01')])?.id).toBe(2);
  });

  it('returns null when the school has no terms', () => {
    expect(pickTerm([])).toBeNull();
  });
});

describe('termProblem', () => {
  it('accepts a named term with dates in order', () => {
    expect(termProblem('Term 1', '2027-02-01', '2027-05-01')).toBeNull();
  });

  it('explains what is missing or wrong', () => {
    expect(termProblem('  ', '2027-02-01', '2027-05-01')).toMatch(/name/);
    expect(termProblem('Term 1', '1/2/2027', '2027-05-01')).toMatch(/2027-02-01/);
    expect(termProblem('Term 1', '2027-05-01', '2027-02-01')).toMatch(/after it starts/);
  });
});
