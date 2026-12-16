import {
  combinationsFor,
  describeRule,
  frameworkSections,
  learnerRules,
  pagesLabel,
  periodsFor,
  rulesFor,
  subjectCounts,
  type LevelCurriculum,
  type ProgrammeClass,
  type ProgrammeRule,
} from './programme';

const s1: ProgrammeClass = {
  id: 8,
  name: 'S3',
  grade: 10,
  subjects: [
    { id: 1, code: 'MATH', name: 'Mathematics', compulsory: true },
    { id: 2, code: 'ENG', name: 'English', compulsory: true },
    { id: 3, code: 'ICT', name: 'Information and Communication Technology', compulsory: false },
  ],
};

const names = new Map([
  ['ENG', 'English'],
  ['MATH', 'Mathematics'],
  ['ISC', 'Integrated Science'],
  ['SST', 'Social Studies'],
  ['PHY', 'Physics'],
  ['CHE', 'Chemistry'],
  ['PMATH', 'Principal Mathematics'],
]);

const rules: ProgrammeRule[] = [
  { key: 'electives-s3-s4', kind: 'elective_limit', classes: ['S3', 'S4'], max_electives: 2 },
  {
    key: 'exam-ple',
    kind: 'exam',
    board: 'UNEB',
    name: 'Primary Leaving Examination (PLE)',
    classes: ['P7'],
    subjects: ['ENG', 'MATH', 'ISC', 'SST'],
    note: 'Religious Education is assessed within Social Studies.',
  },
  {
    key: 'components-re',
    kind: 'components',
    classes: ['P4'],
    subject: 'RE',
    components: ['Christian Religious Education (CRE)', 'Islamic Religious Education (IRE)'],
    choose: 1,
  },
  {
    key: 'a-level-combinations',
    kind: 'combinations',
    classes: ['S5', 'S6'],
    combinations: [{ code: 'PCM', subjects: ['PHY', 'CHE', 'PMATH'] }],
  },
];

describe('subjectCounts', () => {
  it('counts compulsory subjects and electives', () => {
    expect(subjectCounts(s1)).toEqual({ compulsory: 2, electives: 1 });
  });
});

describe('rulesFor', () => {
  it('returns only the rules for that class', () => {
    expect(rulesFor(rules, 'S3').map((r) => r.key)).toEqual(['electives-s3-s4']);
    expect(rulesFor(rules, 'P7').map((r) => r.key)).toEqual(['exam-ple']);
    expect(rulesFor(rules, 'S1')).toEqual([]);
  });
});

describe('describeRule', () => {
  it('explains elective limits', () => {
    expect(describeRule(rules[0], names)).toBe('Learners choose up to 2 electives.');
  });

  it('names an exam and its subjects', () => {
    expect(describeRule(rules[1], names)).toBe(
      'UNEB Primary Leaving Examination (PLE): English, Mathematics, Integrated Science and Social Studies. Religious Education is assessed within Social Studies.',
    );
  });

  it('lists the options for a subject with components', () => {
    expect(describeRule(rules[2], names)).toBe(
      'One of: Christian Religious Education (CRE) or Islamic Religious Education (IRE).',
    );
  });
});

describe('combinationsFor', () => {
  it('spells out each combination with subject names', () => {
    expect(combinationsFor(rules, 'S5', names)).toEqual([
      { code: 'PCM', subjects: 'Physics, Chemistry and Principal Mathematics' },
    ]);
    expect(combinationsFor(rules, 'S3', names)).toEqual([]);
  });
});

describe('the Lower Secondary CBC rules', () => {
  const cbc: ProgrammeRule[] = [
    { key: 'electives-s1-s2', kind: 'elective_limit', classes: ['S1', 'S2'], min_electives: 1, max_electives: 1 },
    { key: 'electives-s3-s4', kind: 'elective_limit', classes: ['S3', 'S4'], min_electives: 1, max_electives: 2, source: { document: 'ncdc-lsc-framework-2019', pages: '11–12' } },
    { key: 'alt-general-science', kind: 'alternative', classes: ['S1', 'S2', 'S3', 'S4'], subject: 'GSC', replaces: ['BIO', 'CHE', 'PHY'], requires: 'approved_accommodation' },
    { key: 'alt-open', kind: 'alternative', classes: ['S1'], subject: 'XYZ', replaces: ['ENG'] },
    {
      key: 'periods-s3-s4',
      kind: 'periods',
      classes: ['S3', 'S4'],
      minutes: 40,
      total: 40,
      subjects: { MATH: 5, ENG: 6, PHY: 4, GSC: 6 },
      electives: 3,
      practical_electives: 4,
      other: [{ name: 'Library period', periods: 1 }],
      note: 'The framework\'s recommendation.',
    },
  ];
  const cbcNames = new Map([...names, ['GSC', 'General Science']]);

  it('words an elective rule with a minimum', () => {
    expect(describeRule(cbc[0], names)).toBe('Learners choose exactly one elective.');
    expect(describeRule(cbc[1], names)).toBe('Learners choose one or two electives.');
  });

  it('gives a learner the elective range, the alternatives only a school can arrange and those they may choose', () => {
    const generalScience = { subject: 'GSC', replaces: ['BIO', 'CHE', 'PHY'] };
    expect(learnerRules(cbc, 'S1')).toEqual({ electives: { min: 1, max: 1 }, approvalOnly: [generalScience], swaps: [{ subject: 'XYZ', replaces: ['ENG'] }] });
    expect(learnerRules(cbc, 'S3')).toEqual({ electives: { min: 1, max: 2 }, approvalOnly: [generalScience], swaps: [] });
    // Without a minimum (the older rule) a learner's combination is not checked.
    expect(learnerRules(rules, 'S3')).toEqual({ electives: null, approvalOnly: [], swaps: [] });
  });

  it("lays out a class's time allocation, most periods first, alternatives marked", () => {
    expect(periodsFor(cbc, 'S3', cbcNames)).toEqual({
      minutes: 40,
      total: 40,
      note: 'The framework\'s recommendation.',
      pages: '',
      rows: [
        { name: 'English', periods: 6 },
        { name: 'General Science (alternative)', periods: 6 },
        { name: 'Mathematics', periods: 5 },
        { name: 'Physics', periods: 4 },
        { name: 'Each elective', periods: 3 },
        { name: 'A practical elective', periods: 4 },
        { name: 'Library period', periods: 1 },
      ],
    });
    expect(periodsFor(cbc, 'S1', cbcNames)).toBeNull();
    // A subject the framework times that the class offers as an elective is marked as one (review register R2).
    expect(periodsFor(cbc, 'S3', cbcNames, new Set(['PHY']))?.rows.find((r) => r.periods === 4)?.name).toBe('Physics (elective)');
  });

  it("names a rule's source pages", () => {
    expect(pagesLabel('12')).toBe('p. 12');
    expect(pagesLabel('11–12')).toBe('pp. 11–12');
    expect(pagesLabel('11, 15')).toBe('pp. 11, 15');
    expect(pagesLabel('')).toBe('');
  });
});

describe("a level's curriculum framework", () => {
  let ids = 0;
  const el = (kind: LevelCurriculum['elements'][number]['kind'], code: string, pages: string, assessed = true, source = '') => ({ id: ++ids, kind, code, name: code, summary: '', indicators: [], assessed, pages, source });
  const lsc: LevelCurriculum = {
    id: 1,
    name: 'Uganda Lower Secondary — Competency-Based Curriculum (CBC)',
    short_name: 'Uganda Lower Secondary CBC',
    version_label: 'Framework 2019',
    status: 'active',
    basis: 'official',
    curriculum_authority: 'NCDC',
    exam_authority: 'UNEB',
    qualification: 'Uganda Certificate of Education (UCE)',
    effective_date: null,
    source: null,
    elements: [
      el('key_learning_outcome', 'KLO1', '6'),
      el('generic_skill', 'GS1', '7–8'),
      el('generic_skill', 'GS2', '7–8'),
      el('value', 'V1', '7', false),
      el('cross_cutting_issue', 'CC1', '10'),
    ],
  };

  it('groups the elements in the framework\'s order, with their pages', () => {
    expect(frameworkSections(lsc).map((s) => [s.title, s.pages, s.items.map((i) => i.code), s.assessed])).toEqual([
      ['Key Learning Outcomes', 'p. 6', ['KLO1'], true],
      ['Generic skills', 'pp. 7–8', ['GS1', 'GS2'], true],
      ['Values', 'p. 7', ['V1'], false],
      ['Cross-cutting issues', 'p. 10', ['CC1'], true],
    ]);
  });

  it('names the document the pages are in when it is not the curriculum\'s own source', () => {
    const asc: LevelCurriculum = {
      ...lsc,
      elements: [
        el('generic_skill', 'critical-thinking', '3', true, 'Advanced Secondary Curriculum: Biology Syllabus'),
        el('value', 'respect', '4', false, 'Advanced Secondary Curriculum: Biology Syllabus'),
      ],
    };
    expect(frameworkSections(asc).map((s) => s.pages)).toEqual([
      'Advanced Secondary Biology Syllabus, p. 3',
      'Advanced Secondary Biology Syllabus, p. 4',
    ]);
  });

  it('keeps the level in the name, as Primary takes its elements from the Lower Secondary framework', () => {
    const primary: LevelCurriculum = {
      ...lsc,
      elements: [el('key_learning_outcome', 'self-assured', '6', true, 'Lower Secondary Curriculum: Curriculum Framework')],
    };
    expect(frameworkSections(primary).map((s) => s.pages)).toEqual(['Lower Secondary Curriculum Framework, p. 6']);
  });

  it('still lists the pages when a cached response from before the source field has none', () => {
    const { source: _source, ...old } = el('generic_skill', 'critical-thinking', '3', true);
    const cached = { ...lsc, elements: [old] } as unknown as LevelCurriculum;
    expect(frameworkSections(cached).map((s) => s.pages)).toEqual(['p. 3']);
  });
});
