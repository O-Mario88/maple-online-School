import { addable, changeOf, type IndependentMark, isMuted, partSays, type ProgressRow, progressSummary, type RoomMessage, type RoomSettings, settingsProblem, shownThread } from './squad-room';

const mark = (marks: number, max = 10, support: IndependentMark['support'] = 'alone'): IndependentMark => ({ task: 'Check', marks, max, support });
const row = (name: string, before: IndependentMark | null, after: IndependentMark | null): ProgressRow => ({ id: name, name, face: null, before, after, took: { messages: 0, partsDone: 0, partsGiven: 0 } });

describe('whether a squad helped its learners', () => {
  it('compares two pieces of work each learner did alone, as a share of their marks', () => {
    expect(changeOf(row('A', mark(6), mark(16, 20)))).toEqual({ kind: 'up', points: 20 });
    expect(changeOf(row('B', mark(6), mark(6)))).toEqual({ kind: 'same', points: 0 });
    expect(changeOf(row('C', mark(7), mark(5)))).toEqual({ kind: 'down', points: -20 });
  });

  it('never compares work done with help, or with help nobody recorded', () => {
    expect(changeOf(row('A', mark(4), mark(9, 10, 'helped')))).toEqual({ kind: 'unlike', points: null });
    expect(changeOf(row('B', mark(4, 10, 'unknown'), mark(9)))).toEqual({ kind: 'unlike', points: null });
  });

  it('counts a learner who is not assessed yet apart, and never as no progress', () => {
    const rows = [row('A', mark(6), mark(8)), row('B', mark(6), mark(6)), row('C', mark(5), null)];

    expect(changeOf(rows[2]).kind).toBe('waiting');
    expect(progressSummary(rows)).toEqual({ better: 1, compared: 2, waiting: 1, unlike: 0 });
  });
});

describe('a squad’s discussion', () => {
  const message = (id: number, more: Partial<RoomMessage> = {}): RoomMessage => ({ id, by: { name: 'Joel K.', face: null }, teacher: false, day: '2026-12-24', time: '3:01 PM', text: 'x', file: '', state: 'shown', pinned: false, verified: false, correction: '', ...more });

  it('puts what is pinned first and keeps the rest in order', () => {
    expect(shownThread([message(1), message(2, { pinned: true }), message(3)]).map((m) => m.id)).toEqual([2, 1, 3]);
  });

  it('never keeps a removed message pinned', () => {
    expect(shownThread([message(1), message(2, { pinned: true, state: 'removed' })]).map((m) => m.id)).toEqual([1, 2]);
  });
});

describe('a squad’s members', () => {
  it('mutes a learner through the last day and no longer', () => {
    expect(isMuted({ mutedUntil: '2026-12-25' }, '2026-12-25')).toBe(true);
    expect(isMuted({ mutedUntil: '2026-12-25' }, '2026-12-26')).toBe(false);
    expect(isMuted({ mutedUntil: '' }, '2026-12-24')).toBe(false);
  });

  it('offers only learners of the class who are not in the squad, up to its size', () => {
    const roster = ['a', 'b', 'c'].map((id) => ({ id, name: id, face: null }));
    expect(addable(roster, [{ id: 'a' }], 2).map((l) => l.id)).toEqual(['b', 'c']);
    expect(addable(roster, [{ id: 'a' }, { id: 'b' }], 2)).toEqual([]);
  });
});

describe('a squad’s settings', () => {
  const fine: RoomSettings = { name: 'Algebra Lab', description: '', objective: 'Solve equations', max: 5, start: '2026-12-01', end: '', coModerator: '', rules: 'Be kind.', attachments: true, video: true, groupWork: true };

  it('needs a name no other squad has, a purpose, rules and room for who is in it', () => {
    expect(settingsProblem(fine, 4, ['Number Sense'])).toBe('');
    expect(settingsProblem({ ...fine, name: 'number sense' }, 4, ['Number Sense'])).toBe('There is already a squad called number sense.');
    expect(settingsProblem({ ...fine, objective: ' ' }, 4, [])).toBe('Say what the squad is for.');
    expect(settingsProblem({ ...fine, max: 3 }, 4, [])).toBe('The squad has 4 learners. Its maximum can’t be less.');
    expect(settingsProblem({ ...fine, rules: '' }, 4, [])).toBe('Write the discussion rules.');
    expect(settingsProblem({ ...fine, end: '2026-11-30' }, 4, [])).toBe('The squad ends after it starts.');
  });
});

describe('how a learner took part', () => {
  it('says their messages and their own parts of the group work', () => {
    expect(partSays({ messages: 0, partsDone: 0, partsGiven: 0 })).toEqual({ messages: 'No messages', parts: 'None given' });
    expect(partSays({ messages: 1, partsDone: 0, partsGiven: 1 })).toEqual({ messages: '1 message', parts: '0 of 1 handed in' });
    expect(partSays({ messages: 12, partsDone: 2, partsGiven: 3 })).toEqual({ messages: '12 messages', parts: '2 of 3 handed in' });
  });
});
