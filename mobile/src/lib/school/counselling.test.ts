import {
  blankSession,
  counsellorRows,
  dueLine,
  followUpLine,
  sessionBody,
  sessionLine,
  sessionProblem,
  summaryLine,
  type CounselSession,
  type CounselSummary,
  type SessionDraft,
} from './counselling';

const session: CounselSession = {
  id: 4,
  school_id: 1,
  school_name: 'Hillside',
  held_on: '2026-11-04',
  style: 'individual',
  area: 'psychosocial',
  learners: [{ id: 9, name: 'Amina K.' }],
  notes_agreed: true,
  notes: 'Misses home.',
  plan: 'Write to her aunt.',
  referral: '',
  follow_up_on: '2026-11-11',
  closed_at: null,
};

const summary: CounselSummary = {
  school_id: 1,
  school_name: 'Hillside',
  term: { id: 3, name: 'Term 3', start: '2026-09-07', end: '2026-12-04' },
  sessions: 12,
  individual: 8,
  group: 4,
  academic: 5,
  career: 3,
  psychosocial: 4,
  referred: 2,
  follow_ups: [
    { counsellor: 'Grace A.', due_on: '2026-11-02', sessions: 2, overdue: true },
    { counsellor: 'Grace A.', due_on: '2026-11-09', sessions: 1, overdue: false },
    { counsellor: 'Peter O.', due_on: '2026-11-06', sessions: 1, overdue: false },
  ],
  counsellors: [
    { id: 5, name: 'Grace A.', by_role: true },
    { id: 6, name: 'Peter O.', by_role: false },
  ],
  nameable: [{ id: 7, name: 'Ruth N.' }],
};

const draft = (over: Partial<SessionDraft> = {}): SessionDraft => ({ ...blankSession(1, '2026-11-04'), learnerIds: [9], ...over });

describe('a session in the counsellor’s own list', () => {
  it('reads its day, style, area and who it was with', () => {
    expect(sessionLine(session)).toBe('Wed 4 Nov 2026 · Individual · Psychosocial · Amina K.');
    expect(sessionLine({ ...session, style: 'group', area: 'career', learners: [{ id: 9, name: 'Amina K.' }, { id: 10, name: 'Ben M.' }, { id: 11, name: 'Joy T.' }] })).toBe(
      'Wed 4 Nov 2026 · Group · Career · Amina K., Ben M. and 1 more',
    );
  });

  it('says when to follow up, and whether it is late or closed', () => {
    expect(followUpLine(session, '2026-11-05')).toEqual({ text: 'Follow up on Wed 11 Nov 2026', late: false });
    expect(followUpLine(session, '2026-11-12')).toEqual({ text: 'Follow-up was due Wed 11 Nov 2026', late: true });
    expect(followUpLine({ ...session, follow_up_on: null }, '2026-11-05')).toEqual({ text: 'No follow-up set', late: false });
    expect(followUpLine({ ...session, closed_at: '2026-11-20T10:00:00Z' }, '2026-11-25')).toEqual({ text: 'Closed', late: false });
  });
});

describe('recording a session', () => {
  it('starts on the day with nothing chosen', () => {
    expect(blankSession(2, '2026-11-04')).toEqual({
      schoolId: 2,
      heldOn: '2026-11-04',
      style: 'individual',
      area: 'academic',
      learnerIds: [],
      notesAgreed: false,
      notes: '',
      plan: '',
      referral: '',
      followUpOn: '',
    });
  });

  it('says what is missing before it is sent, as the API would', () => {
    expect(sessionProblem(draft())).toBeNull();
    expect(sessionProblem(draft({ heldOn: '4/11/26' }))).toMatch(/year, month and day/);
    expect(sessionProblem(draft({ learnerIds: [] }))).toMatch(/Choose the learner/);
    expect(sessionProblem(draft({ learnerIds: [9, 10] }))).toMatch(/one learner/);
    expect(sessionProblem(draft({ style: 'group', learnerIds: [9] }))).toMatch(/two or more/);
    expect(sessionProblem(draft({ notes: 'Said a lot.' }))).toMatch(/agreed/);
    expect(sessionProblem(draft({ notesAgreed: true, notes: 'Said a lot.' }))).toBeNull();
    expect(sessionProblem(draft({ followUpOn: '2026-11-01' }))).toMatch(/before the session/);
    expect(sessionProblem(draft({ followUpOn: 'soon' }))).toMatch(/year, month and day/);
    expect(sessionProblem(draft({ plan: 'x'.repeat(1001) }))).toMatch(/1000/);
  });

  it('sends only what the API takes, and drops notes the learner did not agree to', () => {
    expect(sessionBody(draft({ notes: '  kept? ', plan: ' Meet again. ', followUpOn: '' }))).toEqual({
      school_id: 1,
      held_on: '2026-11-04',
      style: 'individual',
      area: 'academic',
      learner_ids: [9],
      notes_agreed: false,
      notes: '',
      plan: 'Meet again.',
      referral: '',
      follow_up_on: null,
    });
    expect(sessionBody(draft({ notesAgreed: true, notes: ' Misses home. ', followUpOn: '2026-11-11' }))).toMatchObject({ notes: 'Misses home.', follow_up_on: '2026-11-11' });
  });
});

describe('what a school’s leaders see', () => {
  it('counts the term’s sessions without saying what was said', () => {
    expect(summaryLine(summary)).toBe('12 sessions in Term 3: 8 individual, 4 group · 5 academic, 3 career, 4 psychosocial · 2 referred');
    expect(summaryLine({ ...summary, term: null, sessions: 1, individual: 1, group: 0, academic: 1, career: 0, psychosocial: 0, referred: 0 })).toBe(
      '1 session so far: 1 individual, 0 group · 1 academic, 0 career, 0 psychosocial · none referred',
    );
    expect(summaryLine({ ...summary, sessions: 0 })).toBe('No sessions recorded in Term 3 yet.');
  });

  it('names a due follow-up by counsellor and day only', () => {
    expect(dueLine(summary.follow_ups[0])).toBe('Grace A. · 2 follow-ups overdue since Mon 2 Nov 2026');
    expect(dueLine(summary.follow_ups[2])).toBe('Peter O. · 1 follow-up due Fri 6 Nov 2026');
  });

  it('lists the counsellors for the Academics table, with their follow-ups due', () => {
    expect(counsellorRows(summary)).toEqual([
      ['1', 'Grace A.', 'Counsellor', '3'],
      ['2', 'Peter O.', 'Named by the school', '1'],
    ]);
  });
});
