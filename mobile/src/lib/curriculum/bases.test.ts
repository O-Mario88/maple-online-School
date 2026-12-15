import {
  BASES_NOTE,
  basesLevel,
  basesLine,
  basesProblems,
  basisBands,
  constructsOfTopics,
  mapleBases,
  subjectByConstructs,
  trimBases,
  type Basis,
} from './bases';

const basis = (name: string): Basis => ({ name, four: 'Fully', three: 'Mostly', two: 'Partly', one: 'Barely' });

describe('bases of assessment', () => {
  it('starts from Table 2’s five bases in Maple’s words, each whole', () => {
    const bases = mapleBases();
    expect(bases.map((b) => b.name)).toEqual([
      'Interpreting the task',
      'Generating ideas',
      'Connecting ideas',
      'Presenting ideas coherently',
      'Making an informed judgement',
    ]);
    expect(basesProblems(bases)).toEqual([]);
  });

  it('names what a set of bases lacks', () => {
    expect(basesProblems([basis('Only one')])).toEqual(['Give the activity 2 to 8 bases of assessment.']);
    expect(basesProblems([basis('One'), { ...basis(' '), three: '' }])).toEqual(['Name basis 2.', 'Say what scores 3 for basis 2.']);
    expect(basesProblems([basis('One'), { ...basis('Two'), four: 'x'.repeat(501) }])).toEqual(['Keep what scores 4 for basis 2 under 500 characters.']);
  });

  it('trims what it sends and lists the scores highest first', () => {
    expect(trimBases([{ name: ' A ', four: ' 4 ', three: '3 ', two: ' 2', one: '1' }])).toEqual([{ name: 'A', four: '4', three: '3', two: '2', one: '1' }]);
    expect(basisBands(basis('A')).map((b) => b.score)).toEqual([4, 3, 2, 1]);
  });

  it('reads a total as the Assessment Framework’s performance level (NR11)', () => {
    // Five bases: 5 to 20 in intervals of 3.
    expect([5, 7, 8, 10, 11, 13, 14, 16, 17, 20].map((t) => basesLevel(t, 5))).toEqual([
      'elementary', 'elementary', 'basic', 'basic', 'satisfactory', 'satisfactory', 'outstanding', 'outstanding', 'exceptional', 'exceptional',
    ]);
    // Six bases: 6 to 24 in intervals of 4.
    expect([6, 10, 14, 18, 22, 24].map((t) => basesLevel(t, 6))).toEqual(['elementary', 'basic', 'satisfactory', 'outstanding', 'exceptional', 'exceptional']);
    expect(basesLine({ total: 15, min: 5, max: 20, level: 'outstanding' })).toBe('15 of 20 (from 5) · Outstanding');
  });

  it('says the score is the school’s, not UNEB’s', () => {
    expect(BASES_NOTE).toContain('reported to parents');
    expect(BASES_NOTE).toContain('does not count towards UNEB');
  });
});

describe('the subject’s constructs', () => {
  const construct = (id: number, number: number, topics: number[]) => ({
    id, number, name: `Construct ${number}`, other_name: '', description: '', objective: '', pages: '1',
    topics: topics.map((t) => ({ id: t, name: `Topic ${t}`, class: 'S5' })),
  });
  const level = {
    assessment: {
      version_label: 'Curriculum 2025', status: 'active' as const, pages: '4', source: null,
      subjects: [{ id: 9, code: 'BIO', name: 'Biology', constructs: 2, papers: 2, constructs_awaited: false,
        guideline: { title: 'Biology Assessment Guidelines', constructs: [construct(101, 1, [1, 2]), construct(102, 2, [3])] } }],
    },
  };

  it('knows a subject its level assesses by constructs', () => {
    expect(subjectByConstructs(level, 9)?.code).toBe('BIO');
    expect(subjectByConstructs(level, 10)).toBeNull();
    expect(subjectByConstructs({ assessment: { ...level.assessment, status: 'draft' } }, 9)).toBeNull();
    expect(subjectByConstructs(undefined, 9)).toBeNull();
  });

  it('offers the constructs of the chosen topics, in order', () => {
    const subject = subjectByConstructs(level, 9);
    expect(constructsOfTopics(subject, [3, 1]).map((c) => c.id)).toEqual([101, 102]);
    expect(constructsOfTopics(subject, [7])).toEqual([]);
    expect(constructsOfTopics(null, [1])).toEqual([]);
  });
});
