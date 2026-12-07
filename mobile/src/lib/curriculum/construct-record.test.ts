import { constructLine, type ConstructLevel, type ConstructRecord, gradeLine, gradeTone, RECORD_NOTE } from './construct-record';

const level = (over: Partial<ConstructLevel> = {}): ConstructLevel => ({
  id: 1,
  number: 1,
  name: 'Cells',
  activities: 0,
  result: null,
  weight: 0,
  descriptor: null,
  ...over,
});

const record = (over: Partial<ConstructRecord> = {}): ConstructRecord => ({
  constructs: [level(), level({ id: 2, number: 2, name: 'Plants' })],
  assessed: 0,
  average_weight: null,
  grade: '',
  ...over,
});

describe('a construct record', () => {
  it('gives the grade once every construct has a level, and how far it has come until then', () => {
    expect(gradeLine(record())).toBe('No construct assessed yet');
    expect(gradeLine(record({ assessed: 1 }))).toBe('1 of 2 constructs assessed');
    expect(gradeLine(record({ assessed: 2, grade: 'C', average_weight: 3.3 }))).toBe('Grade C · average weight 3.3');
    expect(gradeLine(record({ assessed: 2, grade: 'A', average_weight: 5 }))).toBe('Grade A · average weight 5.0');
  });

  it('reads a construct as its level, weight and combined score', () => {
    expect(constructLine(level())).toBe('Not assessed yet');
    const outstanding = level({ activities: 2, weight: 4, result: { total: 25, min: 9, max: 36, level: 'outstanding' } });
    expect(constructLine(outstanding)).toBe('Outstanding · weight 4 · 25 of 36 from 2 activities');
    const one = level({ activities: 1, weight: 2, result: { total: 8, min: 5, max: 20, level: 'basic' } });
    expect(constructLine(one)).toBe('Basic · weight 2 · 8 of 20 from 1 activity');
  });

  it('tones the grade without ranking the learner', () => {
    expect(gradeTone('A')).toBe('good');
    expect(gradeTone('B')).toBe('good');
    expect(gradeTone('C')).toBe('accent');
    expect(gradeTone('D')).toBe('warning');
    expect(gradeTone('E')).toBe('warning');
    expect(gradeTone('')).toBe('neutral');
  });

  it('is labelled the school’s record, never a UNEB result', () => {
    expect(RECORD_NOTE).toMatch(/school’s record from its Activities of Integration/);
    expect(RECORD_NOTE).toMatch(/not a UNEB result or prediction/);
  });
});
