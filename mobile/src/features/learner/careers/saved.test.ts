import { savesNow, seedSaves, toggleCareer } from './saved';

const seed = (careers: string[]) => ({ careers, programs: [], actions: [] });

describe('the learner’s Career Compass saves', () => {
  // First: the saves as the app opens, before anyone's are seeded.
  test('a sample build seeds once and keeps what the learner changed', () => {
    seedSaves(seed(['nurse']));
    toggleCareer('engineer');
    seedSaves(seed(['nurse']));
    expect(savesNow().careers).toEqual(['nurse', 'engineer']);
  });

  test('the same learner keeps what they changed when their Career Compass loads again', () => {
    seedSaves(seed(['nurse']), 'learner-2');
    toggleCareer('nurse');
    seedSaves(seed(['nurse']), 'learner-2');
    expect(savesNow().careers).toEqual([]);
  });

  test('another learner never sees the last one’s saves', () => {
    seedSaves(seed(['nurse']), 'learner-3');
    seedSaves(seed(['teacher']), 'learner-4');
    expect(savesNow().careers).toEqual(['teacher']);
  });
});
