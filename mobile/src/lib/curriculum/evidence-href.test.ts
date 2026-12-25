import { evidenceHref, workHref } from './progress';

describe('where the work behind a level opens', () => {
  it('is the assignment itself for a level a teacher set while marking one', () => {
    expect(evidenceHref('assignment', 'mathematics', 191)).toEqual({ pathname: '/learn/assignments/[id]/feedback', params: { id: '191' } });
  });

  it('is its tab in the subject for everything else', () => {
    expect(evidenceHref('activity_of_integration', 'mathematics', 18)).toEqual(workHref('integration', 'mathematics', 18));
    expect(evidenceHref('practical', 'biology', 3)).toEqual(workHref('practical', 'biology', 3));
  });
});
