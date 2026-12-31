import { type ApiSupport, firstHelpTime, helpItems } from './help-data';

const NOW = new Date('2026-12-31T09:00:00Z'); // 12:00 in Kampala
const one: ApiSupport = {
  id: 7, subject: 'Mathematics', skill: 'Percentage profit.', outcome: '', objective: '', done_when: '', resource_kind: 'exercise', resource_title: 'Profit and Loss Exercise',
  effort_minutes: 10, due_on: '2027-01-01', required: true, home_action: 'Ask Liam to explain the profit on one thing you sold.', fallback: '', state: 'assigned', teacher: 'Tessa Nakimuli', actions: [], choices: [],
};
const did = (action: string, at: string, scheduled_for: string | null = null) => ({ action, at, scheduled_for });

describe('how a parent can help', () => {
  test('says what was set, for how long, by when and by whom', () => {
    expect(helpItems([one], NOW)).toEqual([
      { id: 7, title: 'Mathematics: Percentage profit', set: 'Profit and Loss Exercise', action: one.home_action, facts: 'Profit and Loss Exercise · About 10 minutes · Practice due Fri, 1 Jan · Set by Tessa Nakimuli', planned: null, done: null },
    ]);
  });

  test('names reading, a day gone by, and no day at all', () => {
    const due = (change: Partial<ApiSupport>) => helpItems([{ ...one, ...change }], NOW)[0].facts.split(' · ')[2];
    expect(due({ resource_kind: 'library_item' })).toBe('Reading due Fri, 1 Jan');
    expect(due({ resource_kind: 'video' })).toBe('Due Fri, 1 Jan');
    expect(due({ due_on: '2026-12-30' })).toBe('Practice was due Wed, 30 Dec');
    expect(due({ due_on: '' })).toBe('Set by Tessa Nakimuli');
  });

  test('keeps the last time chosen while it is to come, and the day the family helped', () => {
    const later = did('schedule', '2026-12-31T08:00:00Z', '2026-12-31T16:00:00Z');
    expect(helpItems([{ ...one, actions: [did('schedule', '2026-12-31T07:00:00Z', '2027-01-02T16:00:00Z'), later] }], NOW)[0].planned).toBe('Today · 7:00 PM');
    expect(helpItems([{ ...one, actions: [later] }], new Date('2026-12-31T17:00:00Z'))[0].planned).toBeNull();
    expect(helpItems([{ ...one, actions: [later, did('tried', '2026-12-31T16:30:00Z')] }], NOW)[0]).toMatchObject({ planned: null, done: 'Thu, 31 Dec' });
  });

  test('offers this evening, or tomorrow evening once it has passed', () => {
    expect(firstHelpTime(NOW)).toEqual({ day: '2026-12-31', time: '19:00' });
    expect(firstHelpTime(new Date('2026-12-31T16:30:00Z'))).toEqual({ day: '2027-01-01', time: '19:00' });
  });
});
