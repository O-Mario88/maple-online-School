import type { MasteryIntelligence, SkillMasteryNode, SubjectMatrixRow, TopicHeatmapCell } from '@/lib/mastery/mastery';
import { nextMilestone, topicState } from '@/lib/progress';

import { activityChart, skillTreeProgress, skillTreeSubjects, topicOutcomes } from './skill-tree-data';
import type { SubjectProgressPage } from '@/lib/curriculum/progress';

const subject = (key: string, name: string, mastered: number, total: number): SubjectMatrixRow =>
  ({ subject_key: key, subject_name: name, mastered_skills: mastered, total_skills: total }) as SubjectMatrixRow;
const topic = (key: string, id: string, name: string, mastered: number, total: number, score: number | null = null): TopicHeatmapCell =>
  ({ subject_key: key, topic_id: id, topic_name: name, mastered_skills: mastered, total_skills: total, weighted_mastery_score: score }) as TopicHeatmapCell;
const skill = (key: string, topicId: string, id: string, title: string, status: SkillMasteryNode['status'], pct: number | null = null): SkillMasteryNode =>
  ({ subject_key: key, topic_id: topicId, skill_id: id, title, status, display_mastery_pct: pct }) as SkillMasteryNode;

const api = {
  subject_matrix: [subject('maths', 'Mathematics', 3, 9), subject('bio', 'Biology', 0, 0)],
  topics: [
    topic('maths', '1', 'Numbers', 2, 2, 90),
    topic('maths', '2', 'Fractions', 1, 3, 40),
    topic('maths', '3', 'Algebra', 0, 2),
    topic('maths', '4', 'Ratio', 0, 1),
    topic('maths', '5', 'Graphs', 0, 1),
  ],
  skills: [
    skill('maths', '1', 'n1', 'Numbers', 'mastered', 92),
    skill('maths', '2', 'f1', 'Equivalent Fractions', 'mastered', 88),
    skill('maths', '2', 'f2', 'Operations with Fractions', 'developing', 45),
    skill('maths', '2', 'f3', 'Fraction Word Problems', 'not_yet_assessed'),
  ],
} as unknown as MasteryIntelligence;

describe("the learner's skill tree from the mastery API", () => {
  const subjects = skillTreeSubjects(api);

  it('has a tab for each subject with skills, counting the skills mastered', () => {
    expect(subjects.map((s) => [s.name, s.done, s.total])).toEqual([['Mathematics', 3, 9]]);
  });

  it('leads with Mathematics and English, as the design does, then keeps the API order', () => {
    const more = {
      ...api,
      subject_matrix: [subject('bio', 'Biology', 0, 2), subject('eng', 'English', 0, 2), ...api.subject_matrix],
      topics: [...api.topics, topic('bio', 'b1', 'Cells', 0, 1), topic('bio', 'b2', 'Respiration', 0, 1), topic('eng', 'e1', 'Reading', 0, 1), topic('eng', 'e2', 'Writing', 0, 1)],
    } as MasteryIntelligence;
    expect(skillTreeSubjects(more).map((s) => s.name)).toEqual(['Mathematics', 'English', 'Biology']);
  });

  it('roots the tree in the first topic and branches the next four, which leads down to the feedback card', () => {
    const tree = subjects[0].tree;
    expect(tree.root).toEqual({ id: '1', name: 'Numbers', done: 2, total: 2, percent: 90 });
    expect(tree.topics.map((t) => t.name)).toEqual(['Fractions', 'Algebra', 'Ratio', 'Graphs']);
    // A sixth topic has no place on the tree, but its skills still count.
    const six = { ...api, topics: [...api.topics, topic('maths', '6', 'Vectors', 0, 1)] } as MasteryIntelligence;
    expect(skillTreeSubjects(six)[0].tree.topics.map((t) => t.name)).toEqual(['Fractions', 'Algebra', 'Ratio', 'Graphs']);
    expect(skillTreeSubjects(six)[0].total).toBe(10);
  });

  it('draws the topics with marked work or a next step wherever they come in the syllabus, still in its order', () => {
    const later = [topic('maths', '6', 'Vectors', 0, 1), { ...topic('maths', '7', 'Business Arithmetic', 0, 1, 0), score_so_far: 90 }, topic('maths', '8', 'Sets', 0, 1)];
    const eight = { ...api, topics: [...api.topics, ...later], recommendations: [{ topic_id: '8', topic_name: 'Sets', priority: 1, title: 'Revisit Sets', steps: [], estimated_minutes: 20 }] } as unknown as MasteryIntelligence;
    const { tree } = skillTreeSubjects(eight)[0];
    expect([tree.root, ...tree.topics].map((t) => t.name)).toEqual(['Numbers', 'Fractions', 'Algebra', 'Business Arithmetic', 'Sets']);
    // Marked 9 out of 10 with no score yet: what the work was given, never 0%.
    expect(tree.topics[2].percent).toBe(90);
  });

  it("gives a topic its own skills as key skills, leaving out one that only repeats the topic's name", () => {
    const fractions = subjects[0].tree.topics[0];
    expect(fractions.leaves.map((l) => [l.name, l.percent])).toEqual([
      ['Equivalent Fractions', 88],
      ['Operations with Fractions', 45],
      ['Fraction Word Problems', null],
    ]);
    expect(subjects[0].tree.topics[1].leaves).toEqual([]);
  });

  it("reads every topic's outcomes from the subject pages loaded so far", () => {
    const page = { topics: [{ id: 3, learning_outcomes: [{ id: 7, code: '', description: 'Simplify expressions', level: 'developing', evidence: [], practice: null }] }] } as unknown as SubjectProgressPage;
    expect(topicOutcomes([page, undefined])).toEqual({ '3': [{ id: 7, description: 'Simplify expressions', level: 'developing' }] });
  });

  it("makes a topic's learning outcomes its key skills where it has any, each with the level last recorded", () => {
    const outcomes = { '3': [{ id: 7, description: 'Simplify expressions', level: 'developing' }, { id: 8, description: 'Expand brackets', level: '' }] };
    const [maths] = skillTreeSubjects(api, outcomes);
    const algebra = maths.tree.topics[1];
    expect([algebra.done, algebra.total]).toEqual([0, 2]);
    expect([maths.done, maths.total]).toEqual([3, 9]);
    expect(algebra.leaves).toEqual([
      { id: 'outcome-7', name: 'Simplify expressions', percent: null, level: 'developing' },
      { id: 'outcome-8', name: 'Expand brackets', percent: null },
    ]);
  });

  it('counts a topic with outcomes by its outcomes at Demonstrating, in the topic and its subject', () => {
    const outcomes = { '2': ['demonstrating', 'demonstrating', 'developing', ''].map((level, i) => ({ id: i, description: `O${i}`, level })) };
    const [maths] = skillTreeSubjects(api, outcomes);
    expect([maths.tree.topics[0].done, maths.tree.topics[0].total]).toEqual([2, 4]);
    expect([maths.done, maths.total]).toEqual([4, 10]);
  });

  it('colours a topic by its mastery percentage, and an unassessed one as not started', () => {
    const tree = subjects[0].tree;
    expect(topicState(tree, '1')).toBe('almost');
    expect(topicState(tree, '2')).toBe('review');
    expect(topicState(tree, '3')).toBe('notStarted');
    expect(topicState(tree, '5')).toBe('notStarted');
  });

  it("gives each subject feedback on the learner's progress with what to do next, from the mastery and outcome records", () => {
    const outcomes = { '3': [{ id: 7, description: 'Simplify expressions', level: 'further_practice' }, { id: 8, description: 'Expand brackets', level: 'developing' }] };
    const mastery = {
      ...api,
      recommendations: [
        { subject_key: 'maths', topic_id: '3', topic_name: 'Algebra', outcome_id: 7, priority: 2, title: 'Practise: Like terms', steps: [], estimated_minutes: 15 },
        { subject_key: 'maths', topic_id: '2', topic_name: 'Fractions', priority: 1, title: 'Practise: Fractions of amounts', steps: [], estimated_minutes: 25 },
      ],
    } as unknown as MasteryIntelligence;
    const [maths] = skillTreeSubjects(mastery, outcomes);
    expect(maths.feedback.summary).toBe("You've shown 3 of 9 key skills in Mathematics in marked work. Numbers is going well. Focus next on Fractions.");
    expect(maths.feedback.recommendations).toEqual([
      { id: 'topic-2', text: 'Practise: Fractions of amounts', detail: 'Fractions · about 25 min', state: 'review', pick: { id: '2' } },
      { id: 'outcome-7', text: 'Practise: Like terms', detail: 'Algebra · about 15 min', state: 'struggling', pick: { id: 'outcome-7', topic: '3' } },
    ]);
  });

  it('keeps a percentage on a topic with marked work while too little is published for a score', () => {
    const early = { ...api, topics: api.topics.map((t, i) => (i === 0 ? { ...t, weighted_mastery_score: null, score_so_far: 20 } : t)) } as MasteryIntelligence;
    expect(skillTreeSubjects(early)[0].tree.root.percent).toBe(20);
  });

  it('says so when there is nothing to recommend yet', () => {
    const bare = { ...api, topics: api.topics.map((t) => ({ ...t, mastered_skills: 0, weighted_mastery_score: null })), subject_matrix: [subject('maths', 'Mathematics', 0, 9)] } as MasteryIntelligence;
    const [maths] = skillTreeSubjects(bare);
    expect(maths.feedback).toEqual({ summary: "You've shown 0 of 9 key skills in Mathematics in marked work. Start with Numbers: your first marked work will show here.", recommendations: [] });
  });

  it("names the learner when their teacher or parent reads the feedback", () => {
    const [maths] = skillTreeSubjects(api, {}, 'Daniel');
    expect(maths.feedback.summary).toBe('Daniel has shown 3 of 9 key skills in Mathematics in marked work. Numbers is going well. Keep practising to keep these skills strong.');
    const bare = { ...api, topics: api.topics.map((t) => ({ ...t, mastered_skills: 0, weighted_mastery_score: null })), subject_matrix: [subject('maths', 'Mathematics', 0, 9)] } as MasteryIntelligence;
    expect(skillTreeSubjects(bare, {}, 'Daniel')[0].feedback.summary).toBe(
      "Daniel has shown 0 of 9 key skills in Mathematics in marked work. Start with Numbers: Daniel's first marked work will show here.",
    );
  });

  it("locks no real topic, since the curriculum records no order between a class's topics", () => {
    const tree = subjects[0].tree;
    expect(tree.topics.map((t) => t.prereq)).toEqual([[], [], [], []]);
    expect(nextMilestone(tree)).toBeNull();
  });
});

describe("the Skill Tree's panels from the mastery API", () => {
  const withDates = {
    ...api,
    skills: api.skills.map((k) => ({ ...k, latest_evidence_date: k.skill_id === 'f1' ? '2026-12-03' : k.skill_id === 'n1' ? '2026-11-20' : null })),
  } as MasteryIntelligence;
  const p = skillTreeProgress(withDates, { curriculum: 'Uganda CBC (Lower Secondary)', now: new Date('2026-12-17T09:00:00Z') });

  it("counts this month's gain as the share of skills first mastered on evidence from this month", () => {
    // One of the nine Mathematics skills was mastered on December's evidence: 11 points.
    expect(p.monthGain).toBe(11);
    expect(p.termMastered).toBe(3);
  });

  it("names the learner's curriculum and draws each subject with its icon tile and colour", () => {
    expect(p.curricula).toEqual(['Uganda CBC (Lower Secondary)']);
    expect(p.subjects[0]).toMatchObject({ name: 'Mathematics', icon: { art: { icon: 'calculator', tone: 'blue' } } });
  });

  it('keeps the activity chart empty until there is learning time to show', () => {
    expect(p.activity.categories.map((c) => c.label)).toEqual(['Video Lessons', 'Practice Questions', 'Assignments', 'Live Classes', 'Reading']);
    expect(p.activity.week.flat().every((h) => h === 0)).toBe(true);
  });
});

describe("the Learning Activity chart from the learner's time per day", () => {
  // Thursday 17 December 2026.
  const now = new Date(2026, 11, 17, 12);
  const day = (date: string, m: Partial<Record<'video' | 'practice' | 'live', number>>) => ({
    date,
    video_minutes: m.video ?? 0,
    practice_minutes: m.practice ?? 0,
    assignment_minutes: 0,
    live_minutes: m.live ?? 0,
    reading_minutes: 0,
  });
  const chart = activityChart(
    [day('2026-12-07', { video: 60 }), day('2026-12-14', { video: 30, live: 45 }), day('2026-12-17', { practice: 90 }), day('2026-11-30', { video: 600 })],
    now,
  );

  it("shows this week's hours, Monday to Sunday, in the design's categories", () => {
    expect(chart.week[0]).toEqual([0.5, 0, 0, 0.75, 0]);
    expect(chart.week[3]).toEqual([0, 1.5, 0, 0, 0]);
    expect(chart.week[6]).toEqual([0, 0, 0, 0, 0]);
  });

  it("shows this month's hours as the average for each weekday so far, leaving out last month", () => {
    // December's Mondays so far are the 7th and the 14th; 30 November belongs to last month.
    expect(chart.month[0]).toEqual([0.75, 0, 0, 0.375, 0]);
    // Thursdays: 3, 10 and 17.
    expect(chart.month[3]).toEqual([0, 0.5, 0, 0, 0]);
  });
});
