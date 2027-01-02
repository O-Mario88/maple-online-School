import { toast } from '@/lib/toast';

import { addCareerStep } from './CareerPath';
import { addAction, addCareerSteps, changeAction, changeEvent, eventsAnswered, savesNow, seedSaves, toggleCareer, wasPutBack } from './saved';

jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
jest.mock('@/lib/api/client', () => ({ API_URL: 'http://localhost' }));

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

describe('registering for an event', () => {
  beforeEach(() => (toast as jest.Mock).mockClear());

  test('says so only once it is kept', () => {
    seedSaves(seed([]), 'learner-10');
    changeEvent('gs1', 'registered', 'Registered.');
    expect(toast).not.toHaveBeenCalled();
    eventsAnswered({}, true); // an earlier save's answer
    expect(toast).not.toHaveBeenCalled();
    eventsAnswered({ gs1: 'registered' }, true);
    expect(toast).toHaveBeenCalledWith('Registered.');
    expect(savesNow().events).toEqual({ gs1: 'registered' });
  });

  test('is put back when it is refused, and putting it back is not sent as a change', () => {
    seedSaves(seed([]), 'learner-11');
    changeEvent('gs1', 'registered', 'Registered.');
    eventsAnswered({ gs1: 'registered' }, false);
    expect(savesNow().events).toEqual({});
    expect(toast).not.toHaveBeenCalled();
    expect([wasPutBack(), wasPutBack()]).toEqual([true, false]);
  });
});

describe('career steps', () => {
  test('several added at once each have their own id', () => {
    seedSaves(seed([]), 'learner-12');
    addAction({ id: 'a-1', text: 'Attend: one', due: '2027-01-02', done: false });
    addAction({ id: 'a-1', text: 'Attend: two', due: '2027-01-02', done: false });
    addAction({ id: 'a-1', text: 'Attend: three', due: '2027-01-02', done: false });
    expect(new Set(savesNow().actions.map((a) => a.id)).size).toBe(3);
  });

  test('one that is there already is said to be', () => {
    seedSaves(seed([]), 'learner-13');
    addCareerStep([{ text: 'Attend: one' }], 'Attend: one', '2027-01-02');
    expect(toast).toHaveBeenLastCalledWith('Already in My Plan');
    expect(savesNow().actions).toEqual([]);
  });

  test('the same words for another program are another step', () => {
    const lake = { kind: 'program', id: 'lake' } as const;
    seedSaves(seed([]), 'learner-14');
    addCareerStep(savesNow().actions, 'Apply: Medicine', '2027-01-02', lake);
    addCareerStep(savesNow().actions, 'Apply: Medicine', '2027-01-02', lake);
    addCareerStep(savesNow().actions, 'Apply: Medicine', '2027-01-02', { kind: 'program', id: 'north' });
    expect(savesNow().actions.map((a) => a.source?.id)).toEqual(['lake', 'north']);
  });
});

test('a step the learner rewords keeps what it was added as, so adding it again adds nothing', () => {
  const source = { kind: 'program' as const, id: 'reworded-lake' };
  const mine = () => savesNow().actions.filter((a) => a.source?.id === source.id);
  addCareerSteps([{ text: 'Apply: Nursing', due: '2027-02-28', source }]);
  changeAction(mine()[0].id, { text: 'Send the form', due: '2027-02-20' });
  changeAction(mine()[0].id, { text: 'Send the form with Mum', due: '2027-02-20' });
  addCareerSteps([{ text: 'Apply: Nursing', due: '2027-02-28', source }]);
  expect(mine().map((a) => [a.text, a.source?.step])).toEqual([['Send the form with Mum', 'Apply: Nursing']]);
});
