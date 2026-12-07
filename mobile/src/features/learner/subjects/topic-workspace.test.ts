import {
  alignmentBadge,
  coverage,
  pagesLabel,
  paperHref,
  partLine,
  questionLine,
  questionTitle,
  resourceLine,
  syllabusBadge,
  syllabusLine,
  type TopicQuestion,
  type TopicResource,
  type TopicSyllabus,
} from './topic-workspace';

const resource = (over: Partial<TopicResource> = {}): TopicResource => ({
  id: 'r1',
  title: 'Fractions Made Easy',
  description: '',
  content_type: 'textbook',
  topic: 1,
  topic_name: 'Fractions',
  duration_seconds: null,
  cover: null,
  published_at: null,
  alignment: 'unverified',
  parts: [],
  outcomes: [],
  ...over,
});

const question = (over: Partial<TopicQuestion> = {}): TopicQuestion => ({
  id: 1,
  paper: { board: 'uneb-uce', subject: 'mathematics', year: 2019, title: 'Mathematics Paper 1', exam: 'UCE (S4)', label: 'legacy' },
  kind: 'question',
  label: 'Question 3',
  pages: '4',
  marks: 6,
  outcomes: [],
  ...over,
});

describe('alignment badges for learners', () => {
  it('names what a reviewer decided, and nothing for a resource nobody has reviewed', () => {
    expect(alignmentBadge('aligned')).toEqual({ label: 'Matches the curriculum', tone: 'good' });
    expect(alignmentBadge('partially_aligned')).toEqual({ label: 'Covers part of the topic', tone: 'info' });
    expect(alignmentBadge('supplementary')).toEqual({ label: 'Extra practice', tone: 'accent' });
    expect(alignmentBadge('legacy')).toEqual({ label: 'Older syllabus', tone: 'warning' });
    expect(alignmentBadge('unverified')).toBeNull();
  });
});

describe('pages and parts', () => {
  it('reads one page or a range', () => {
    expect(pagesLabel('4')).toBe('p. 4');
    expect(pagesLabel('10-14')).toBe('pp. 10–14');
    expect(pagesLabel('10–14')).toBe('pp. 10–14');
    expect(pagesLabel('')).toBe('');
  });

  it('lists the parts placed on the topic, the whole resource needing no words', () => {
    expect(partLine([{ kind: 'chapter', label: 'Chapter 2: Fractions as decimals', pages: '10-14' }])).toBe('Chapter 2: Fractions as decimals, pp. 10–14');
    expect(
      partLine([
        { kind: 'section', label: '2.1', pages: '' },
        { kind: 'section', label: '2.3', pages: '20' },
      ]),
    ).toBe('2.1 · 2.3, p. 20');
    expect(partLine([{ kind: 'whole', label: '', pages: '' }])).toBe('');
  });
});

describe('coverage of the topic outcomes', () => {
  it('counts the outcomes covered against the topic', () => {
    expect(coverage([5], 2)).toBe('Covers 1 of 2 outcomes');
    expect(coverage([5, 6], 2)).toBe('Covers both outcomes');
    expect(coverage([5], 1)).toBe('Covers the outcome');
    expect(coverage([5, 6, 7], 3)).toBe('Covers all 3 outcomes');
    expect(coverage([], 3)).toBe('');
  });
});

describe('a resource line', () => {
  it('joins its parts and coverage', () => {
    const r = resource({ parts: [{ kind: 'chapter', label: 'Chapter 2', pages: '10-14' }], outcomes: [5] });
    expect(resourceLine(r, 2)).toBe('Chapter 2, pp. 10–14 · Covers 1 of 2 outcomes');
    expect(resourceLine(resource(), 2)).toBe('');
  });
});

describe('past paper questions', () => {
  it('reads the question, its page and marks', () => {
    expect(questionLine(question())).toBe('Question 3 · p. 4 · 6 marks');
    expect(questionLine(question({ marks: 1, pages: '' }))).toBe('Question 3 · 1 mark');
    expect(questionLine(question({ kind: 'whole', label: '', marks: null, pages: '' }))).toBe('The whole paper');
  });

  it('names the paper with its year once', () => {
    expect(questionTitle(question().paper)).toBe('Mathematics Paper 1, 2019');
    expect(questionTitle({ ...question().paper, title: 'UNEB UCE Mathematics 2025', year: 2025 })).toBe('UNEB UCE Mathematics 2025');
  });

  it('opens the paper page', () => {
    expect(paperHref(question().paper)).toEqual({ pathname: '/past-papers/[board]/[subject]/[year]', params: { board: 'uneb-uce', subject: 'mathematics', year: '2019' } });
  });
});

const syllabus = (over: Partial<TopicSyllabus> = {}): TopicSyllabus => ({
  basis: 'maple_adaptation',
  curriculum: 'Maple Primary CBC adaptation',
  competency: 'Uses fractions to share and compare quantities.',
  term: 2,
  periods: 16,
  strand: '',
  source: 'Primary Seven Curriculum, Set One',
  pages: '149–151',
  choice: null,
  constructs: null,
  ...over,
});

describe('where a topic sits in a syllabus Maple holds', () => {
  it("labels Maple's adaptation as Maple's, never as the official syllabus", () => {
    expect(syllabusBadge(syllabus())).toEqual({ label: 'Maple CBC Adaptation', tone: 'accent' });
    expect(syllabusBadge(syllabus({ basis: 'official' }))).toEqual({ label: 'Verified Syllabus', tone: 'good' });
  });

  it('says when it is taught and the pages it is adapted from', () => {
    expect(syllabusLine(syllabus())).toBe('Term 2 · 16 periods · Adapted from Primary Seven Curriculum, Set One, pp. 149–151');
    expect(syllabusLine(syllabus({ basis: 'official', term: null, periods: null, pages: '' }))).toBe('From Primary Seven Curriculum, Set One');
    expect(syllabusLine(syllabus({ term: null, periods: 1, source: '', pages: '' }))).toBe('1 period');
  });

  it('names the strand of the subject the topic belongs to first', () => {
    expect(syllabusLine(syllabus({ strand: 'Islamic Religious Education', term: 1, periods: 4, pages: '233–235' }))).toBe(
      'Islamic Religious Education · Term 1 · 4 periods · Adapted from Primary Seven Curriculum, Set One, pp. 233–235',
    );
  });
});
