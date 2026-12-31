import {
  buildSubjectCatalog,
  categoryCounts,
  filterSubjectCatalog,
  groupTopicsByTerm,
  parseWorkspaceRoute,
  RESOURCE_CATEGORIES,
  sortSubjectCatalog,
  subjectHeaderMetrics,
  topicTermMap,
  WORKSPACE_TABS,
  type SubjectAssignmentItem,
} from './subject-workspace';
import type { PracticePaper, SubjectPage } from './subject-library';

const P6 = { id: 6, name: 'P6', board: 'uneb-ple' };

const PAGE: SubjectPage = {
  subject: {
    key: 'class-61',
    name: 'Mathematics',
    slug: 'mathematics',
    subject: 1,
    class: 61,
    level: P6,
    topics: 6,
    resources: 4,
    kinds: { textbook: 1, notes: 1, video: 1, worksheet: 1 },
    lessons: 2,
    done: 1,
    activities: 0,
    exercises: 0,
    latest_topic: '',
  },
  topics: [
    { id: 101, name: 'Whole Numbers and Operations', strand: 'Number', school_choice: '', term: null },
    { id: 102, name: 'Factors and Multiples', strand: 'Number', school_choice: '', term: null },
    { id: 103, name: 'Fractions and Decimals', strand: 'Number', school_choice: '', term: null },
    { id: 104, name: 'Measurement', strand: 'Measures', school_choice: '', term: null },
    { id: 105, name: 'Geometry', strand: 'Geometry', school_choice: '', term: null },
    { id: 106, name: 'Data Handling', strand: 'Statistics', school_choice: '', term: null },
  ],
  lessons: [
    { id: 501, title: 'Understanding Decimals', topic: 103, seconds: 1440, done: true },
    { id: 502, title: 'Multiplying Whole Numbers', topic: 101, seconds: 1200, done: false },
  ],
  resources: [
    {
      id: 'bk-p6-math',
      title: 'Mathematics P6 Textbook',
      description: 'Complete Primary 6 NCDC textbook',
      content_type: 'textbook',
      topic: null,
      topic_name: '',
      duration_seconds: null,
      cover: null,
      published_at: '2026-02-01T00:00:00Z',
    },
    {
      id: 'notes-frac',
      title: 'Topic Notes: Fractions and Decimals',
      description: 'Place values, tenths and hundredths',
      content_type: 'notes',
      topic: 103,
      topic_name: 'Fractions and Decimals',
      duration_seconds: null,
      cover: null,
      published_at: '2026-02-10T00:00:00Z',
    },
    {
      id: 'vid-geom',
      title: 'Angles & Polygons Video',
      description: 'Geometry walkthrough',
      content_type: 'video',
      topic: 105,
      topic_name: 'Geometry',
      duration_seconds: 900,
      cover: null,
      published_at: '2026-03-01T00:00:00Z',
    },
    {
      id: 'ws-meas',
      title: 'Measurement Practice Sheet',
      description: 'Length, mass and capacity',
      content_type: 'worksheet',
      topic: 104,
      topic_name: 'Measurement',
      duration_seconds: null,
      cover: null,
      published_at: '2026-02-20T00:00:00Z',
    },
  ],
  exercises: [
    {
      id: 901,
      title: 'Topic Exercises: Fractions & Decimals',
      topic: 103,
      topic_name: 'Fractions and Decimals',
      outcome: 'Convert between fractions and decimals',
      difficulty: 'standard',
      status: 'published',
      questions: 20,
      attempts: 0,
      best: null,
      lesson: null,
    },
  ],
  activities: [
    {
      id: 801,
      title: 'Market Change Integration Activity',
      framing: 'Real-life market budgeting with decimals',
      origin: 'maple',
      status: 'published',
      steps: 4,
      due_at: null,
      attempt_status: '',
      outcomes_verified: true,
    },
  ],
  practicals: [],
  projects: [
    {
      id: 701,
      title: 'Real-Life Applications of Decimals',
      framing: 'Investigate decimal measurements in school trade',
      origin: 'maple',
      status: 'published',
      type: 'research',
      grouping: 'group',
      due_at: null,
      milestones: 3,
      weeks: 4,
      handed_in: 0,
      team_status: '',
      outcomes_verified: true,
    },
  ],
};

const PAPERS: PracticePaper[] = [
  {
    id: 1,
    board: 'uneb-ple',
    subject: 'mathematics',
    year: 2025,
    paper: 'Paper 1',
    exam: 'PLE',
    subject_name: 'Mathematics',
    title: 'UNEB PLE Mathematics 2025',
    section: '',
    minutes: 150,
    questions: 32,
    marks: 32,
    saved: false,
    label: 'official_uneb',
    source: '',
    permitted_use: 'unrecorded',
  },
  // Unrelated class exam — must NEVER leak into P6 Mathematics!
  {
    id: 2,
    board: 'uneb-uce',
    subject: 'mathematics',
    year: 2025,
    paper: 'Paper 1',
    exam: 'UCE',
    subject_name: 'Mathematics',
    title: 'UNEB UCE Mathematics 2025',
    section: '',
    minutes: 150,
    questions: 20,
    marks: 20,
    saved: false,
    label: 'official_uneb',
    source: '',
    permitted_use: 'unrecorded',
  },
];

const ASSIGNMENTS: SubjectAssignmentItem[] = [
  {
    id: 'a-1',
    title: 'Assignment: Decimals in Real Life',
    detail: 'Mathematics · Due 18 Dec',
    dueLabel: 'Due 18 Dec',
    state: 'todo',
    badge: 'To do',
    topicId: 103,
    topicName: 'Fractions and Decimals',
    marks: '20 marks',
  },
];

describe('Subject Workspace routing & default landing behavior (SUB-02, SUB-03, SUB-04)', () => {
  it('defaults to the Resources Hub with All Resources when opening a subject afresh', () => {
    expect(parseWorkspaceRoute({})).toEqual({
      tab: 'resources',
      category: 'all',
      projectsSubTab: 'projects',
    });
  });

  it('exposes all 8 persistent subject navigation tabs and 10 resource categories', () => {
    expect(WORKSPACE_TABS.map((t) => t.key)).toEqual([
      'overview',
      'topics',
      'resources',
      'exercises',
      'assignments',
      'assessments',
      'projects',
      'progress',
    ]);
    expect(RESOURCE_CATEGORIES.map((c) => c.key)).toContain('papers');
    expect(RESOURCE_CATEGORIES.map((c) => c.key)).toContain('assignments');
    expect(RESOURCE_CATEGORIES.map((c) => c.key)).toContain('projects');
  });

  it('preserves compatibility with legacy shelf tabs (books, videos, notes, papers, activities)', () => {
    expect(parseWorkspaceRoute({ tab: 'videos' })).toEqual({
      tab: 'resources',
      category: 'videos',
      projectsSubTab: 'projects',
    });
    expect(parseWorkspaceRoute({ tab: 'books' })).toEqual({
      tab: 'resources',
      category: 'books',
      projectsSubTab: 'projects',
    });
    expect(parseWorkspaceRoute({ tab: 'activities' })).toEqual({
      tab: 'projects',
      category: 'projects',
      projectsSubTab: 'activities',
    });
  });
});

describe('Curriculum terms, academic isolation & multi-facet filtering (SUB-05, SUB-06, SUB-07, RES-01..19)', () => {
  const termGroups = groupTopicsByTerm(PAGE.topics);
  const termByTopic = topicTermMap(termGroups);
  const progress = new Map<string, number>([['bk-p6-math', 42]]);
  const catalog = buildSubjectCatalog({
    page: PAGE,
    papers: PAPERS,
    assignments: ASSIGNMENTS,
    progress,
    termByTopic,
  });

  it('keeps topics the syllabus gives no term in one Topics group, in syllabus order, never placing them in a term', () => {
    expect(termGroups.map((g) => [g.term, g.label])).toEqual([[null, 'Topics']]);
    expect(termGroups.flatMap((g) => g.topics.map((t) => [t.number, t.name]))).toEqual(PAGE.topics.map((t, i) => [i + 1, t.name]));
    expect(termByTopic.size).toBe(0);
  });

  it('groups topics by the term the syllabus gives them, with any left over under Topics', () => {
    const [a, b, c] = PAGE.topics;
    const groups = groupTopicsByTerm([
      { ...a, term: 2 },
      { ...b, term: 1 },
      c,
    ]);
    expect(groups.map((g) => [g.label, g.topics.map((t) => t.name)])).toEqual([
      ['Term 1', [b.name]],
      ['Term 2', [a.name]],
      ['Topics', [c.name]],
    ]);
    expect(topicTermMap(groups).get(a.id)).toBe(2);
  });

  it('isolates class-level past papers so UCE papers never leak into P6 Mathematics', () => {
    const paperItems = catalog.filter((i) => i.category === 'papers');
    expect(paperItems.map((i) => i.title)).toEqual(['UNEB PLE Mathematics 2025']);
  });

  it('assigns distinct, type-specific primary CTA labels to every resource type', () => {
    const ctaByKind = new Map(catalog.map((c) => [c.kind, c.ctaLabel]));
    expect(ctaByKind.get('book')).toBe('Resume Reading');
    expect(ctaByKind.get('notes')).toBe('Read Notes');
    expect(ctaByKind.get('lesson')).toBe('Watch Lesson');
    expect(ctaByKind.get('paper')).toBe('Attempt Paper');
    expect(ctaByKind.get('assignment')).toBe('Open Assignment');
    expect(ctaByKind.get('exercise')).toBe('Start Exercise');
    expect(ctaByKind.get('project')).toBe('View Project');
    expect(ctaByKind.get('activity')).toBe('Start Integration Activity');
  });

  it('filters jointly by topic, category and search query while keeping subject-wide books accessible', () => {
    const topic103 = filterSubjectCatalog(catalog, {
      category: 'all',
      term: null,
      topicId: 103,
      query: '',
      status: 'all',
    });
    // Includes Topic 103 notes, video, exercise, assignment, project, AoI + subject-wide book & PLE paper;
    // excludes Topic 105 Geometry video and Topic 104 Measurement sheet!
    expect(topic103.some((i) => i.sourceId === 'notes-frac')).toBe(true);
    expect(topic103.some((i) => i.sourceId === 'bk-p6-math')).toBe(true);
    expect(topic103.some((i) => i.sourceId === 'vid-geom')).toBe(false);
    expect(topic103.some((i) => i.sourceId === 'ws-meas')).toBe(false);

    const searchDecimals = filterSubjectCatalog(catalog, {
      category: 'all',
      term: null,
      topicId: null,
      query: 'decimals',
      status: 'all',
    });
    expect(searchDecimals.length).toBeGreaterThanOrEqual(4);
    expect(searchDecimals.every((i) => `${i.title} ${i.meta} ${i.topicName}`.toLowerCase().includes('decimal'))).toBe(true);
  });

  it('computes real category and header metrics with zero hardcoded values', () => {
    const counts = categoryCounts(catalog, { term: null, topicId: null, query: '', status: 'all' });
    expect(counts.all).toBe(catalog.length);
    expect(counts.books).toBe(1);
    expect(counts.notes).toBe(1);
    expect(counts.videos).toBe(3); // 1 library video + 2 recorded lessons
    expect(counts.papers).toBe(1);
    expect(counts.assignments).toBe(1);
    expect(counts.exercises).toBe(1);
    expect(counts.projects).toBe(2); // 1 project + 1 AoI

    const metrics = subjectHeaderMetrics({
      page: PAGE,
      termGroups,
      totalCatalogCount: catalog.length,
      outcomesCount: 24,
    });
    expect(metrics).toEqual({ terms: 0, topics: 6, outcomes: 24, resources: catalog.length });
  });

  it('sorts catalog by title cleanly', () => {
    const sorted = sortSubjectCatalog(catalog, 'title');
    expect(sorted[0].title <= sorted[sorted.length - 1].title).toBe(true);
  });
});
