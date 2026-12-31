/** Planning and holding a Study Squad's session: its times, what the form still needs, and the rows the teacher reads. */
import { type ApiSession, closesUsually, firstMoment, momentIso, momentLabel, momentOf, newSessionProblem, type NewSession, sessionRows, sessionsOf, shortTitle, skillsOf, timesOf, timesProblem } from './squad-sessions';

const NOW = new Date('2026-12-31T06:00:00Z'); // 9:00 AM in Kampala
const draft: NewSession = { squad: '13', skill: 'Percentage profit', question: 'Why is the cost price the whole?', start: { day: '2026-12-31', time: '16:00' }, minutes: 40, closes: { day: '2027-01-01', time: '18:00' }, call: false, link: '', lobby: false, leader: '' };

describe('a moment of a session', () => {
  it('is written, sent and read back in school time', () => {
    const at = { day: '2026-12-31', time: '16:00' };
    expect(momentLabel(at)).toBe('Thu, 31 Dec · 4:00 PM');
    expect(momentIso(at)).toBe('2026-12-31T13:00:00.000Z');
    expect(momentOf('2026-12-31T13:00:00Z')).toEqual(at);
    expect(momentOf('2026-12-31T21:30:00Z')).toEqual({ day: '2027-01-01', time: '00:30' });
  });

  it('starts at 4:00 PM today, or tomorrow once that is too near', () => {
    expect(firstMoment(NOW)).toEqual({ day: '2026-12-31', time: '16:00' });
    expect(firstMoment(new Date('2026-12-31T12:45:00Z'))).toEqual({ day: '2027-01-01', time: '16:00' });
    expect(closesUsually({ day: '2026-12-31', time: '16:00' })).toEqual({ day: '2027-01-01', time: '18:00' });
  });
});

it('offers half hours from 6:00 AM to 9:00 PM, and keeps an odd time already chosen', () => {
  const labels = timesOf('16:15').map((t) => t.label);
  expect([labels[0], labels.at(-1)]).toEqual(['6:00 AM', '9:00 PM']);
  expect(labels.slice(20, 23)).toEqual(['4:00 PM', '4:15 PM', '4:30 PM']);
});

describe('what a new session still needs', () => {
  it('is nothing once it has a squad with an open chat, a question and a time to come', () => {
    expect(newSessionProblem(draft, 'open', NOW)).toBe('');
  });

  it.each<[string, Partial<NewSession>, 'open' | 'closed', string]>([
    ['a squad', { squad: '' }, 'open', 'Choose a squad.'],
    ['an open chat', {}, 'closed', 'Open this squad’s chat first: the question is answered there.'],
    ['a question', { question: '  ' }, 'open', 'Write the question the squad will answer.'],
    ['a time to come', { start: { day: '2026-12-31', time: '08:00' } }, 'open', 'Choose a time that is still to come.'],
    ['time to answer', { closes: { day: '2026-12-31', time: '16:30' } }, 'open', 'Answers can’t close before the session ends.'],
    ['an end to answers', { closes: { day: '2027-01-20', time: '18:00' } }, 'open', 'Answers close at most 14 days after the session.'],
    ['a call’s link', { call: true }, 'open', 'Paste the link of your Microsoft Teams meeting.'],
    ['a call’s lobby', { call: true, link: 'https://teams.microsoft.com/l/meetup-join/x' }, 'open', 'Say that people wait in the Teams lobby until you let them in.'],
  ])('says it needs %s', (_, change, chat, says) => {
    expect(newSessionProblem({ ...draft, ...change }, chat, NOW)).toBe(says);
  });

  it('holds a moved session to the same times', () => {
    expect(timesProblem(draft, NOW)).toBe('');
    expect(timesProblem({ ...draft, start: { day: '2026-12-30', time: '16:00' } }, NOW)).toBe('Choose a time that is still to come.');
  });
});

it('names a session by its skill, cut at a word where the server’s title is shorter', () => {
  expect(shortTitle('Percentage profit')).toBe('Percentage profit');
  expect(shortTitle('Express profit or loss as a percentage.')).toBe('Express profit or loss as a percentage');
  const long = 'work out profit and loss '.repeat(8);
  expect(shortTitle(long).length).toBeLessThanOrEqual(120);
  expect(shortTitle(long)).toMatch(/\w…$/);
});

it('offers the squad’s topic and that topic’s outcomes as skills', () => {
  const topics = [{ name: 'Business Arithmetic (Term 1)', outcomes: ['Work out profit'] }, { name: 'Fractions', outcomes: ['Add fractions'] }];
  expect(skillsOf('Business Arithmetic', topics)).toEqual(['Business Arithmetic', 'Work out profit']);
  expect(skillsOf('Set theory', topics)).toEqual(['Set theory']);
  expect(skillsOf('', topics)).toEqual([]);
});

const api: ApiSession = { id: 6, squad_id: 13, title: 'Percentage profit', question: 'Why?', agenda: '', starts_at: '2026-12-31T13:00:00Z', ends_at: '2026-12-31T13:40:00Z', respond_by: '2027-01-01T15:00:00Z', way: 'written', status: 'planned', written_because: '', summary: '', unresolved: '', next_action: '', facilitator_id: 1, activity_id: null, activity: '', message_id: 9, going: [], heard_from: [2], not_yet: [1], link_with_former_members: 0 };

describe('the planned sessions', () => {
  it('keeps those of the class’s squads that are still planned, with who has answered', () => {
    const got = sessionsOf([api, { ...api, id: 7, status: 'closed' }, { ...api, id: 8, squad_id: 99 }], [{ id: '13', members: [{ id: '1', name: 'Liam O.' }, { id: '2', name: 'Sarah N.' }] }]);
    expect(got).toEqual([{ id: '6', squad: '13', title: 'Percentage profit', question: 'Why?', start: { day: '2026-12-31', time: '16:00' }, minutes: 40, closes: { day: '2027-01-01', time: '18:00' }, call: false, answered: ['Sarah N.'], notYet: ['Liam O.'] }]);
  });

  it('lists what is coming, soonest first, then what has been held and waits for its summary', () => {
    const [one] = sessionsOf([api], [{ id: '13', members: [] }]);
    const later = { ...one, id: '9', start: { day: '2027-01-04', time: '10:00' } };
    const begun = { ...one, id: '5', start: { day: '2026-12-31', time: '08:00' } };
    expect(sessionRows([later, begun, one], NOW).map((r) => [r.session.id, r.when, r.how, r.begun])).toEqual([
      ['6', 'Today · 4:00 PM', 'In chat', false],
      ['9', 'Mon, 4 Jan · 10:00 AM', 'In chat', false],
      ['5', 'Today · 8:00 AM', 'In chat', true],
    ]);
  });
});
