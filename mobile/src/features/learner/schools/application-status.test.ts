import { sentLine, sentText, sentTitle } from './application-status';

describe('what a sent application says', () => {
  test('waits for the school, then gives its decision', () => {
    expect(sentLine('submitted', 'Hill School')).toBe('Submitted to Hill School');
    expect(sentLine('admitted', 'Hill School')).toBe('Place offered by Hill School');
    expect(sentLine('declined', 'Hill School')).toBe('No place offered by Hill School');
    expect(sentLine('enrolled', 'Hill School')).toBe('Enrolled at Hill School');
  });

  test('a design build, which has no status, still says it was submitted', () => {
    expect(sentTitle(undefined)).toBe('Application submitted');
    expect(sentText(undefined, 'Hill School')).toMatch(/^Hill School has your application/);
  });
});
