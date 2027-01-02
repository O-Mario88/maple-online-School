/** The Go API's squads in the shape the Study Squads page draws, and what its forms send back. */
import type { NewSquad } from './squad-forms';
import { type ApiCase, type ApiDetail, type ApiEvent, type ApiRoster, type ApiSquad, type ApiStudy, type ApiTask, casesOf, type Choice, choiceFor, groupsBody, logOf, markOf, newSquadBody, roomOf, rosterOf, settingsBody, squadsOf, squadsViewOf, tasksOf } from './squads-live';

const BASE = 'http://api.test';
const NOW = new Date('2026-12-24T09:00:00Z');

const choice = (over: Partial<Choice> = {}): Choice => ({ id: 49, name: 'Senior 1 East', subject: 'Mathematics', own: true, teacher: 'Mr Daniel Kato', ...over });

const squad = (over: Partial<ApiSquad> = {}): ApiSquad =>
  ({
    id: 7,
    class_id: 49,
    name: 'Business Arithmetic',
    subject: 'Mathematics',
    topic: 'Profit and loss',
    chat: 'open',
    people: [
      { learner_id: 1, name: 'Amina Nakato', photo: '/api/v1/site/assets/a.jpg' },
      { learner_id: 2, name: 'Amina Namuli', photo: '' },
      { learner_id: 3, name: 'Joel Okot', photo: '' },
    ],
    setup: { class_active: true, learners_verified: true, moderator: 'Mr Daniel Kato', rules_set: true, reporting: true, server_moderation: true, permissions: true },
    ...over,
  }) as ApiSquad;

const roster: ApiRoster = {
  class_id: 49,
  learners: [{ learner_id: 1, name: 'Amina Nakato', photo: '' }],
  topics: [
    { id: 11, name: 'Fractions', term: 1, outcomes: [{ id: 101, text: 'Add fractions' }] },
    { id: 12, name: 'Fractions', term: 2, outcomes: [{ id: 102, text: 'Divide fractions' }, { id: 103, text: 'Compare fractions' }] },
    { id: 13, name: 'Angles', term: 2, outcomes: [] },
  ],
  co_moderators: [{ id: 90, name: 'Ms Ruth Auma' }],
  rules: 'Be kind.',
} as unknown as ApiRoster;

describe('the squads', () => {
  it('goes by short names, and by whole ones where two would read the same', () => {
    const [q] = squadsOf([squad()], BASE);

    expect(q.members.map((m) => m.name)).toEqual(['Amina Nakato', 'Amina Namuli', 'Joel O.']);
    expect(q.members[0].face).toEqual({ uri: 'http://api.test/api/v1/site/assets/a.jpg' });
    expect(q.members[1].face).toBeNull();
  });

  it('draws each topic with its own picture and a book for anything else', () => {
    expect(['Profit and loss', 'Linear equations', 'Angles', 'Fractions', 'Statistics', 'Poetry'].map(markOf)).toEqual(['calculator', 'algebra', 'geometry', 'fraction', 'chart', 'book']);
  });

  it('shows only the chosen class’s squads, cases and events, and no live session', () => {
    const other = squad({ id: 8, class_id: 60 });
    const view = squadsViewOf({ choices: [choice(), choice({ id: 60, name: 'Senior 2' })], choice: choice(), squads: [squad(), other], cases: [], tasks: [], events: [], sessions: [], offers: [], roster, room: null, base: BASE, now: NOW });

    expect(view.squads.map((q) => q.id)).toEqual(['7']);
    expect(view.classes).toEqual(['Senior 1 East', 'Senior 2']);
    expect(view.subjects).toEqual(['Mathematics']);
    expect([view.live, view.upcoming]).toEqual([null, null]);
    expect(view.roster.teacher).toBe('Mr Daniel Kato');
  });

  it('keeps the subject when another class has it, and takes the class’s first when it does not', () => {
    const all = [choice(), choice({ id: 60, name: 'Senior 2', subject: 'Physics' }), choice({ id: 61, name: 'Senior 2' })];

    expect(choiceFor(all, 'Senior 2', 'Mathematics')?.id).toBe(61);
    expect(choiceFor(all, 'Senior 2', 'History')?.id).toBe(60);
    expect(choiceFor(all, 'Senior 9', 'Mathematics')).toBeNull();
  });
});

describe('the moderation queue', () => {
  const item = (over: Partial<ApiCase> = {}): ApiCase =>
    ({
      id: 5,
      squad_id: 7,
      squad: 'Business Arithmetic',
      class_id: 49,
      message_id: 31,
      kind: 'report',
      opened_at: '2026-12-24T08:48:00Z',
      reasons: ['Unkind language', 'Unkind language', 'He was rude'],
      escalated: null,
      decided: null,
      may_decide: true,
      thread: [{ id: 31, learner_id: 3, name: 'Joel Okot', photo: '', staff: false, sent_at: '2026-12-24T07:45:00Z', text: 'Stop asking.', state: 'shown', flagged: true }],
      ...over,
    }) as ApiCase;

  it('says each reason once, how long ago, and which message it is about', () => {
    const [c] = casesOf([item()], BASE, NOW);

    expect(c).toMatchObject({ kind: 'report', about: 'Unkind language · He was rude', ago: '12 min ago', decided: null });
    expect(c.thread[0]).toMatchObject({ by: { name: 'Joel O.' }, time: '10:45 AM', reported: true });
  });

  it('is closed for a teacher who escalated it, and open for the safeguarding lead', () => {
    const escalated = { at: '2026-12-24T08:50:00Z', by: 'Mr Daniel Kato', decision: null, note: 'Please look.' } as unknown as ApiCase['escalated'];

    expect(casesOf([item({ escalated, may_decide: false })], BASE, NOW)[0].decided).toEqual({ decision: 'escalate', note: 'Please look.', by: 'Mr Daniel Kato' });
    expect(casesOf([item({ escalated, may_decide: true })], BASE, NOW)[0].decided).toBeNull();
  });
});

describe('group work and the log', () => {
  it('shows the start of each learner’s own part and keeps all of it for the panel', () => {
    const words = `${'I worked out the stall’s costs from the price list. '.repeat(3)}\nThen I checked them.`;
    const task = { squad_id: 7, activity_id: 16, team_id: 2, title: 'Market survey', brief: '', status: 'in_progress', due_at: '2026-12-28T21:30:00Z', submitted_at: null, report: '', parts: [{ learner_id: 3, name: 'Joel Okot', photo: '', role: 'Researcher', contribution: words, reminded: false }] } as unknown as ApiTask;
    const [t] = tasksOf([task], BASE);

    expect(t).toMatchObject({ id: '7:16', mark: 'survey', due: '2026-12-29', file: '' });
    expect(t.parts[0].evidence.endsWith('…')).toBe(true);
    expect(t.parts[0].evidence.length).toBeLessThanOrEqual(61);
    expect(t.parts[0]).toMatchObject({ learner: '3', words });
  });

  it('names an ended squad from the event itself', () => {
    const event = { id: 3, squad_id: 9, squad: 'Old squad', class_id: 49, squad_ended: true, at: '2026-12-24T08:00:00Z', kind: 'squad_ended', by: 'Mr Daniel Kato', photo: '', by_learner: false, from_chat: '', to_chat: '', reason: 'Term over', case_id: null } as unknown as ApiEvent;

    expect(logOf([event], BASE)[0]).toMatchObject({ squadName: 'Old squad', by: { name: 'Mr Daniel Kato', short: 'Daniel Kato', learner: false }, from: null, to: null, case: '' });
  });
});

describe('what the forms send', () => {
  const draft: NewSquad = { name: ' Fractions ', description: '', topic: 'Fractions (Term 2)', outcomes: ['Compare fractions'], objective: 'Compare', max: 5, learners: ['1', '3'], start: '2026-12-24', end: '', coModerator: 'Ms Ruth Auma', rules: 'Be kind.', video: false, groupWork: true };

  it('tells two topics of one name apart by their term', () => {
    expect(rosterOf(roster, choice(), BASE).topics.map((t) => t.name)).toEqual(['Fractions (Term 1)', 'Fractions (Term 2)', 'Angles']);
    expect(newSquadBody(draft, roster)).toMatchObject({ class_id: 49, topic_id: 12, outcome_ids: [103], learner_ids: [1, 3], name: 'Fractions', co_moderator_id: 90, max_members: 5 });
  });

  it('refuses a topic the class no longer has', () => {
    expect(() => groupsBody([{ name: 'A', topic: 'Vectors', why: '', learners: ['1'] }], 4, roster)).toThrow('That topic is no longer one of the class’s.');
  });
});

describe('a squad’s workspace', () => {
  const detail = {
    id: 7,
    outcomes: ['Work out profit'],
    settings: { name: 'Business Arithmetic', description: '', objective: '', max_members: 5, starts_on: '2026-12-01', ends_on: null, co_moderator_id: 88, co_moderator: 'Mr Gone', rules: '', allow_files: false, allow_video: false, allow_group_work: true },
    members: [
      { learner_id: 1, name: 'Amina Nakato', photo: '', role: 'Coordinator', muted_until: null, in_class: true, removed: null },
      { learner_id: 2, name: 'Joel Okot', photo: '', role: '', muted_until: null, in_class: false, removed: null },
      { learner_id: 3, name: 'Ruth Auma', photo: '', role: '', muted_until: null, in_class: true, removed: { at: '2026-12-20T08:00:00Z', by: 'x', reason: 'y' } },
    ],
    messages: [
      { id: 1, learner_id: 1, name: 'Amina Nakato', photo: '', sent_at: '2026-12-24T07:45:00Z', text: 'In the room', activity_id: null, staff: false, state: 'shown', pinned: false, verified: false, correction: '' },
      { id: 2, learner_id: 1, name: 'Amina Nakato', photo: '', sent_at: '2026-12-24T07:46:00Z', text: 'In an activity', activity_id: 18, staff: false, state: 'shown', pinned: false, verified: false, correction: '' },
    ],
  } as unknown as ApiDetail;
  const invited = [{ id: 4, learner_id: 9, name: 'Moses Kato', photo: '', status: 'declined', purpose: 'p', alternative: 'a', respond_by: '2027-01-06', invited_at: '2026-12-30T08:00:00Z', answered_at: null }] as const;
  const room = () => roomOf(detail, { resources: [], library: [] } as unknown as ApiStudy, [], invited, [{ id: 3, learner_id: 12, name: 'Ruth Achieng', photo: '', asked_at: '2026-12-24T06:40:00Z' }], BASE);

  it('lists who is in it now and the messages of its own room', () => {
    expect(room().members.map((m) => m.id)).toEqual(['1']);
    expect(room().messages.map((m) => m.text)).toEqual(['In the room']);
    expect(room().asking).toEqual([{ id: 3, learner: '12', name: 'Ruth A.', face: null, asked: expect.stringMatching(/9:40 AM$/) }]);
    expect(room().invited).toEqual([{ learner: '9', status: 'declined', by: '2027-01-06' }]);
  });

  it('keeps a co-moderator who has left the list, until another is chosen', () => {
    const { settings } = room();

    expect(settingsBody(settings, roster, detail.settings).co_moderator_id).toBe(88);
    expect(settingsBody({ ...settings, coModerator: 'Ms Ruth Auma' }, roster, detail.settings).co_moderator_id).toBe(90);
    expect(settingsBody({ ...settings, coModerator: '' }, roster, detail.settings).co_moderator_id).toBeNull();
  });
});
