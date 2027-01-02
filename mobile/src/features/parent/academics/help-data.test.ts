import { type ApiHelp, type ApiSupport, betterOf, firstHelpTime, helpItems } from './help-data';

const NOW = new Date('2026-12-31T09:00:00Z'); // 12:00 in Kampala
const one: ApiSupport = {
  id: 7, subject: 'Mathematics', skill: 'Work out percentage profit.', topic: 'Percentages', outcome: '', objective: '', done_when: '', resource_kind: 'exercise', resource_title: 'Profit Exercise',
  effort_minutes: 10, due_on: '2027-01-01', review_on: '2027-01-05', before_percent: 42, required: true, home_action: 'Help set aside 10 quiet minutes for Profit Exercise.', parent_prompt: '', set_together: 'a', fallback: '',
  state: 'assigned', teacher: 'Tessa Nakimuli', actions: [], choices: [],
};
const did = (action: string, at: string, scheduled_for: string | null = null, mine = true) => ({ action, mine, at, scheduled_for });
const read = (...list: ApiSupport[]) => helpItems(list, 'Liam', NOW);

describe('how a parent can help', () => {
  test('what was set together is one thing: where the child stood, what was set, and how far it has come', () => {
    expect(read(one, { ...one, id: 8, resource_title: 'Watch it', effort_minutes: 12, state: 'awaiting_marking' })).toEqual([
      {
        id: 7, subject: 'Mathematics', topic: 'Percentages', says: 'Liam’s last marked work on this was 42%. Tessa Nakimuli set “Profit Exercise” and “Watch it”, about 22 minutes.', action: 'Help set aside 22 quiet minutes.',
        facts: [{ label: 'Finish by', value: 'Fri, 1 Jan' }, { label: 'Done so far', value: '1 of 2' }, { label: 'Checked again', value: 'Tue, 5 Jan' }], finished: false, planned: null, seen: null, done: null,
      },
    ]);
  });

  test('another set is another card, and the teacher’s own words come first', () => {
    const items = read(one, { ...one, id: 9, set_together: 'b', parent_prompt: 'Ask Liam to explain the profit on one thing you sold.' });
    expect(items.map((i) => i.action)).toEqual(['Help set aside 10 quiet minutes.', 'Ask Liam to explain the profit on one thing you sold.']);
  });

  test('says nothing of a mark that isn’t there, a day gone by as gone, and no day as none', () => {
    const [item] = read({ ...one, before_percent: null, topic: '', due_on: '2026-12-30', review_on: '' });
    expect(item).toMatchObject({ topic: 'Work out percentage profit', says: 'Tessa Nakimuli set “Profit Exercise”, about 10 minutes.', facts: [{ label: 'Was due', value: 'Wed, 30 Dec' }, { label: 'Done so far' }] });
    expect(read({ ...one, due_on: '' })[0].facts[0].label).toBe('Done so far');
  });

  test('keeps the last time chosen while it is to come, and the day the family helped', () => {
    const later = did('schedule', '2026-12-31T08:00:00Z', '2026-12-31T16:00:00Z');
    expect(read({ ...one, actions: [did('schedule', '2026-12-31T07:00:00Z', '2027-01-02T16:00:00Z'), later] })[0].planned).toBe('Today · 7:00 PM');
    expect(helpItems([{ ...one, actions: [later] }], 'Liam', new Date('2026-12-31T17:00:00Z'))[0].planned).toBeNull();
    expect(read({ ...one, actions: [later, did('tried', '2026-12-31T16:30:00Z')] })[0]).toMatchObject({ planned: null, done: 'Thu, 31 Dec' });
  });

  test('what still needs the family stands before what they helped with or the child finished', () => {
    const helped = { ...one, id: 1, set_together: 'helped', actions: [did('tried', '2026-12-31T08:00:00Z')] };
    const finished = { ...one, id: 2, set_together: 'finished', state: 'attempted' };
    expect(read(helped, finished, { ...one, id: 3, set_together: 'new' }, { ...one, id: 4, set_together: 'next' }).map((i) => i.id)).toEqual([3, 4, 1, 2]);
  });

  test('once the child has done all of it, there is no time to set aside', () => {
    expect(read({ ...one, state: 'attempted' })[0]).toMatchObject({ finished: true, action: 'Liam has finished it. Marked work will show what changed.' });
  });

  test('seen is each parent’s own word', () => {
    expect(read({ ...one, actions: [did('seen', '2026-12-31T08:00:00Z')] })[0].seen).toBe('Thu, 31 Dec');
    expect(read({ ...one, actions: [did('seen', '2026-12-31T08:00:00Z', null, false)] })[0].seen).toBeNull();
  });

  test('offers this evening, or tomorrow evening once it has passed', () => {
    expect(firstHelpTime(NOW)).toEqual({ day: '2026-12-31', time: '19:00' });
    expect(firstHelpTime(new Date('2026-12-31T16:30:00Z'))).toEqual({ day: '2027-01-01', time: '19:00' });
  });
});

test('what improved says the two marks where there are two, and when it is shown once more', () => {
  const better: ApiHelp['improved'][number] = { subject: 'Mathematics', skill: 'Ratios', before: 41, after: 72, checked_on: '2026-12-29', next_on: '2027-01-08', kept: false };
  expect(betterOf(better, 'Liam', NOW)).toEqual({ title: 'Ratios: 41% to 72%', says: 'Checked on Tue, 29 Dec. Liam will show it once more on Fri, 8 Jan.' });
  expect(betterOf({ ...better, before: null, after: null, next_on: '2026-12-30' }, 'Liam', NOW)).toEqual({ title: 'Ratios', says: 'Checked on Tue, 29 Dec.' });
  expect(betterOf({ ...better, kept: true }, 'Liam', NOW).says).toBe('Checked on Tue, 29 Dec. Liam has shown it again since.');
});
