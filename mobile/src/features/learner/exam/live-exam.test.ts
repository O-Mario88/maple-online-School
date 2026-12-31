/** A practice paper from the API becomes the exam simulator's exam, named, laid out and picked up as the API says. */
import type { components } from '@/lib/api/schema';

import { asMock, examFromPaper, openedAt, paperToOpen } from './live-exam';

type ApiPaper = components['schemas']['PracticePaper'];
type ApiSolution = components['schemas']['PracticeSolution'];

const question = (n: number, figure: string | null = null): ApiPaper['questions'][number] => ({
  n,
  text: `Question ${n}: find AC.`,
  figure_url: figure,
  figure_label: figure ? 'Right-angled triangle ABC' : '',
  options: ['7 cm', '8 cm', '10 cm', '12 cm'],
  domain: n % 2 ? 'knowledge' : 'skills',
  topic: { title: 'Pythagoras’ Theorem', meta: 'S2 Mathematics' },
  kind: 'choice',
  marks: 1,
  solution: solution(),
});

function solution(walkthrough: ApiSolution['walkthrough'] = null): ApiSolution {
  return {
    answer: 2,
    summary: 'The length of AC is 10 cm.',
    steps: [{ label: 'Use Pythagoras’ theorem:', math: 'AC² = AB² + BC²' }],
    scheme: { award: 'B1', answer: 'AC = 10 cm', notes: ['Units required.'] },
    walkthrough,
    guide: [],
  };
}

const PAPER: ApiPaper = {
  id: 7,
  board: 'uneb-uce',
  subject: 'mathematics',
  year: 2023,
  paper: 'Paper 1',
  exam: 'UCE',
  subject_name: 'Mathematics',
  subject_short: 'Math',
  title: 'UCE Mathematics - 2023 Paper 1',
  short_title: 'UCE Math - 2023 Paper 1',
  section: 'Section A',
  sub: 'Practise the objective section.',
  minutes: 90,
  questions: [question(1), question(2, '/api/v1/site/assets/practice/triangle.png'), question(3)],
  crumbs: ['Past Papers', 'UCE Mathematics', '2023 Paper 1', 'Section A'],
  phone_crumbs: ['Past Papers', 'UCE Math 2023'],
  heading: 'UCE Mathematics - 2023 Paper 1',
  phone_heading: 'UCE Math - 2023 Paper 1',
  sections: [{ key: 'Section A', title: 'Section A', questions: 3, marks: 1 }],
  teacher: null,
  video_url: null,
  resume: null,
  set: null,
  label: 'unclassified',
  source: '',
  permitted_use: 'unrecorded',
};

/** The design's paper: under its curriculum, with three sections, a filmed walkthrough and a sitting left part-way. */
const DESCRIBED: ApiPaper = {
  ...PAPER,
  crumbs: ['Uganda NCDC', 'UNEB UCE', 'S4 Mathematics', '2023 Paper 1'],
  phone_crumbs: ['NCDC · UNEB UCE', 'S4 Math 2023'],
  heading: 'UNEB UCE Mathematics · 2023 Paper 1',
  phone_heading: 'UCE Math · 2023 Paper 1',
  sections: [
    { key: 'A', title: 'Section A', questions: 40, marks: 1 },
    { key: 'B', title: 'Section B', questions: 12, marks: 4 },
  ],
  teacher: 'Ms. Nakato',
  video_url: '/api/v1/site/assets/practice/exam-video.jpg',
  questions: [question(1), { ...question(2), solution: solution({ seconds: 134, caption: 'So AC squared.', board: true }) }],
  resume: { mode: 'practice', current: 2, answers: { '1': 2 }, written: {}, flagged: [1], seconds_left: 5325 },
};

describe('examFromPaper', () => {
  const exam = examFromPaper(PAPER, 'https://api.maple.test');

  it('calls the scheme official only on a paper recorded as UNEB’s own', () => {
    expect(exam.official).toBeUndefined();
    expect(examFromPaper({ ...PAPER, label: 'sample' }, '').official).toBeUndefined();
    expect(examFromPaper({ ...PAPER, label: 'official_uneb' }, '').official).toBe(true);
  });

  it('carries the day a timed paper’s solutions open, for the panel that keeps them back', () => {
    expect(asMock(exam, 60, '2027-01-16').opensOn).toBe('2027-01-16');
    expect(asMock(exam, 60).opensOn).toBeUndefined();
  });

  it('names the paper the way the design does, on desktop and phone', () => {
    expect(exam.id).toBe('7');
    expect(exam.title).toBe('UCE Mathematics - 2023 Paper 1');
    expect(exam.phoneTitle).toBe('UCE Math - 2023 Paper 1');
    expect(exam.crumbs).toEqual(['Past Papers', 'UCE Mathematics', '2023 Paper 1', 'Section A']);
    expect(exam.phoneCrumbs).toEqual(['Past Papers', 'UCE Math 2023']);
    expect(exam.sub).toBe('Practise the objective section.');
  });

  it('gives the paper its time allowed and its one section, starting fresh on question 1', () => {
    expect(exam.secondsLeft).toBe(90 * 60);
    expect(exam.sections).toEqual([{ key: 'Section A', title: 'Section A', sub: '3 questions • 1 mark each' }]);
    expect(exam.start).toEqual({ current: 1, answers: {}, flagged: [] });
  });

  it('keeps each question with its options, key, working, scheme and topic', () => {
    expect(exam.questions.map((q) => q.n)).toEqual([1, 2, 3]);
    const q2 = exam.questions[1];
    expect(q2).toMatchObject({ text: 'Question 2: find AC.', answer: 2, domain: 'skills', summary: 'The length of AC is 10 cm.' });
    expect(q2.options).toEqual(['7 cm', '8 cm', '10 cm', '12 cm']);
    expect(q2.steps[0].math).toBe('AC² = AB² + BC²');
    expect(q2.scheme.notes).toEqual(['Units required.']);
    expect(q2.topic.title).toBe('Pythagoras’ Theorem');
  });

  it('serves a figure from the API with what it shows, and leaves questions without one bare', () => {
    expect(exam.questions[1].figure).toEqual({ uri: 'https://api.maple.test/api/v1/site/assets/practice/triangle.png' });
    expect(exam.questions[1].figureLabel).toBe('Right-angled triangle ABC');
    expect(exam.questions[0].figure).toBeNull();
  });

  it('names the paper under its curriculum and class, as the API does', () => {
    const e = examFromPaper(DESCRIBED, '');
    expect(e.crumbs).toEqual(['Uganda NCDC', 'UNEB UCE', 'S4 Mathematics', '2023 Paper 1']);
    expect(e.phoneCrumbs).toEqual(['NCDC · UNEB UCE', 'S4 Math 2023']);
    expect(e.title).toBe('UNEB UCE Mathematics · 2023 Paper 1');
    expect(e.phoneTitle).toBe('UCE Math · 2023 Paper 1');
  });

  it('lists every section with its questions and marks each', () => {
    expect(examFromPaper(DESCRIBED, '').sections).toEqual([
      { key: 'A', title: 'Section A', sub: '40 questions • 1 mark each' },
      { key: 'B', title: 'Section B', sub: '12 questions • 4 marks each' },
    ]);
  });

  it("gives the teacher's walkthrough, the video's still and the filmed question", () => {
    const e = examFromPaper(DESCRIBED, 'https://api.maple.test');
    expect(e.teacher).toBe('Ms. Nakato');
    expect(e.video).toEqual({ uri: 'https://api.maple.test/api/v1/site/assets/practice/exam-video.jpg' });
    expect(e.questions[1].walkthrough).toEqual({ seconds: 134, caption: 'So AC squared.', board: true });
    expect(e.questions[0].walkthrough).toBeUndefined();
  });

  it('picks the sitting up where the learner left it, with the time they had left', () => {
    const e = examFromPaper(DESCRIBED, '');
    expect(e.start).toEqual({ current: 2, answers: { 1: 2 }, flagged: [1] });
    expect(e.secondsLeft).toBe(5325);
  });

  it('has no teacher walkthrough where none was filmed', () => {
    expect(exam.teacher).toBeUndefined();
    expect(exam.video).toBeUndefined();
    expect(exam.questions.every((q) => q.walkthrough === undefined)).toBe(true);
  });

  it('leaves a question the server keeps the solution of locked, with nothing of its answer in the exam', () => {
    const e = examFromPaper({ ...PAPER, questions: [question(1), { ...question(2), solution: null }] }, '');
    expect(e.locked).toEqual([2]);
    const q2 = e.questions[1];
    expect(q2.answer).toBe(-1);
    expect(q2.summary).toBe('');
    expect(q2.steps).toEqual([]);
    expect(q2.scheme).toEqual({ award: '', answer: '', notes: [] });
    expect(q2.walkthrough).toBeUndefined();
    expect(exam.locked).toEqual([]);
  });

  it('counts a single question as one', () => {
    const one = { ...PAPER, questions: [question(1)], sections: [{ key: 'Section A', title: 'Section A', questions: 1, marks: 1 }] };
    expect(examFromPaper(one, '').sections[0].sub).toBe('1 question • 1 mark each');
  });
});

describe('paperToOpen', () => {
  const list = [{ id: 9 }, { id: 4 }];

  it('opens the paper the address names', () => {
    expect(paperToOpen('4', list)).toBe(4);
    expect(paperToOpen(['12'], list)).toBe(12);
  });

  it('opens the newest paper when the address names none, or names something that is not a paper', () => {
    expect(paperToOpen(undefined, list)).toBe(9);
    expect(paperToOpen('uce-math-2023-p1', list)).toBe(9);
    expect(paperToOpen('0', list)).toBe(9);
  });

  it('opens nothing when there are no papers', () => {
    expect(paperToOpen(undefined, [])).toBeNull();
  });
});

describe('a paper opened from a link to one of its questions', () => {
  it('starts on that question and keeps the answers already given', () => {
    const exam = examFromPaper(PAPER, 'http://api.test');
    const begun = { ...exam, start: { current: 1, answers: { 1: 2 }, flagged: [1] } };
    const last = exam.questions[exam.questions.length - 1].n;
    expect(openedAt(begun, String(last)).start).toEqual({ current: last, answers: { 1: 2 }, flagged: [1] });
  });

  it('opens as usual where the link names no question the paper has', () => {
    const exam = examFromPaper(PAPER, 'http://api.test');
    for (const wrong of [undefined, '', '0', '999', 'b', ['1']]) expect(openedAt(exam, wrong)).toBe(exam);
  });
});
