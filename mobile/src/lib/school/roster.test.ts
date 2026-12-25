import { roleLabel } from './roster';

describe('roleLabel', () => {
  it('names school roles in plain words', () => {
    expect(roleLabel('dos')).toBe('Director of studies');
    expect(roleLabel('subject_teacher')).toBe('Subject teacher');
    expect(roleLabel('something_new')).toBe('Something new');
  });
});
