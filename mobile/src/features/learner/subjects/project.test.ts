import {
  milestoneRows,
  parseProject,
  projectLine,
  projectStep,
  readyForFinal,
  teacherTasks,
  teamBadge,
  type ProjectBrief,
  type ProjectSummary,
  type ProjectTeam,
} from './project';

const NOW = new Date('2026-12-05T08:00:00Z');

const brief = (over: Partial<ProjectBrief> = {}): ProjectBrief => ({
  driving_question: '',
  type: 'agricultural',
  grouping: 'individual',
  group_size: null,
  objectives: ['Measure'],
  weeks: 4,
  safety: '',
  reflection_prompt: '',
  defence_question: '',
  first_question: '',
  proposal_required: true,
  milestones: [
    { id: 1, position: 1, title: 'Plan', description: '', evidence_kind: 'research_notes', due_on: null },
    { id: 2, position: 2, title: 'Harvest', description: '', evidence_kind: 'data_calculations', due_on: '2027-02-01' },
  ],
  ...over,
});

const work = (milestone_id: number, status: ProjectTeam['work'][number]['status']) => ({
  milestone_id,
  status,
  evidence: 'Notes',
  saved_by: 'Amina',
  saved_at: '2026-12-01T08:00:00Z',
  submitted_at: status === 'in_progress' ? null : '2026-12-01T08:00:00Z',
  versions: [],
});

const team = (over: Partial<ProjectTeam> = {}): ProjectTeam => ({
  id: 3,
  name: '',
  status: 'active',
  reviewed: true,
  proposal: { title: '', aim: 'Find', method: 'Weigh', resources: '', submitted_at: null, approved_at: null },
  members: [],
  work: [],
  journal: [],
  reviews: [],
  final_report: '',
  final_submitted_at: null,
  final_submissions: 0,
  final_versions: [],
  ...over,
});

const summary = (over: Partial<ProjectSummary> = {}): ProjectSummary => ({
  id: 9,
  title: 'A school garden',
  framing: '',
  origin: 'school',
  status: 'published',
  type: 'agricultural',
  grouping: 'group',
  weeks: 4,
  due_at: null,
  team_status: '',
  milestones: 2,
  handed_in: 0,
  outcomes_verified: false,
  ...over,
});

describe('a project in learners’ words', () => {
  it('names where the team is, nothing before it has a team', () => {
    expect(teamBadge('')).toBeNull();
    expect(teamBadge('proposal_submitted')?.label).toBe('Proposal sent');
    expect(teamBadge('completed')).toEqual({ label: 'Assessed', tone: 'good' });
  });

  it('sums a project up in one line', () => {
    expect(projectLine(summary(), NOW)).toBe('Agricultural · Group project · 4 weeks');
    expect(projectLine(summary({ grouping: 'individual', team_status: 'active', handed_in: 1, origin: 'maple', weeks: 1 }), NOW)).toBe(
      'Agricultural · Individual · 1 week · 1 of 2 milestones handed in · Illustrative Maple project',
    );
    expect(projectLine(summary({ origin: 'maple', outcomes_verified: true }), NOW)).toBe('Agricultural · Group project · 4 weeks · Maple CBC project');
  });

  it('reads the project in the address only when it is one of the list’s', () => {
    expect(parseProject('9', [summary()])).toBe(9);
    expect(parseProject('8', [summary()])).toBeNull();
    expect(parseProject('9x', [summary()])).toBeNull();
    expect(parseProject(undefined, [summary()])).toBeNull();
  });

  it('pairs each milestone with the team’s work and the latest feedback on it', () => {
    const t = team({
      work: [work(1, 'needs_work')],
      reviews: [
        { stage: 'milestone', milestone_id: 1, decision: 'needs_work', feedback: 'Older', reviewer: 'T', reviewed_at: '2026-12-01T08:00:00Z' },
        { stage: 'milestone', milestone_id: 1, decision: 'needs_work', feedback: 'Add the crops', reviewer: 'T', reviewed_at: '2026-12-02T08:00:00Z' },
        { stage: 'proposal', milestone_id: null, decision: 'approved', feedback: '', reviewer: 'T', reviewed_at: '2026-11-30T08:00:00Z' },
      ],
    });
    const rows = milestoneRows(brief(), t);
    expect(rows.map((r) => [r.milestone.id, r.work?.status ?? null, r.feedback?.feedback ?? null, r.open])).toEqual([
      [1, 'needs_work', 'Add the crops', true],
      [2, null, null, true],
    ]);
    expect(milestoneRows(brief(), team({ status: 'proposal_submitted' })).every((r) => !r.open)).toBe(true);
  });

  it('opens the final report once every milestone is handed in', () => {
    expect(readyForFinal(brief(), team({ work: [work(1, 'accepted'), work(2, 'in_progress')] }))).toBe(false);
    expect(readyForFinal(brief(), team({ work: [work(1, 'accepted'), work(2, 'submitted')] }))).toBe(true);
  });

  it('says what the learner does next', () => {
    expect(projectStep(brief(), null)).toBe('start');
    expect(projectStep(brief({ grouping: 'group' }), null)).toBe('wait_for_group');
    expect(projectStep(brief(), team({ status: 'planning' }))).toBe('proposal');
    expect(projectStep(brief(), team({ status: 'proposal_submitted' }))).toBe('proposal_sent');
    expect(projectStep(brief(), team({ status: 'active' }))).toBe('milestones');
    expect(projectStep(brief(), team({ status: 'active', work: [work(1, 'submitted'), work(2, 'accepted')] }))).toBe('final');
    expect(projectStep(brief(), team({ status: 'final_submitted' }))).toBe('final_sent');
    expect(projectStep(brief(), team({ status: 'completed' }))).toBe('done');
  });

  it('tells a teacher what waits for them on a team', () => {
    expect(teacherTasks(team({ status: 'proposal_submitted' }))).toEqual({ proposal: true, milestones: [], final: false });
    expect(teacherTasks(team({ work: [work(1, 'submitted'), work(2, 'accepted')] }))).toEqual({ proposal: false, milestones: [1], final: false });
    expect(teacherTasks(team({ status: 'final_submitted', work: [work(2, 'submitted')] }))).toEqual({ proposal: false, milestones: [2], final: true });
    // Once assessed, a milestone left waiting is closed.
    expect(teacherTasks(team({ status: 'completed', work: [work(2, 'submitted')] })).milestones).toEqual([]);
  });
});
