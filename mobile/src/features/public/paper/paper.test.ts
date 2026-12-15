import type { components } from '@/lib/api/schema';

import { paperCrumbs, paperPageFromApi, samplePaperPage } from './paper';

type ApiPaper = components['schemas']['SitePastPaper'];

const BASE = 'http://localhost:8088';

const api: ApiPaper = {
  sub: 'Real exam. Real experience. Real results.',
  hero_url: '/api/v1/site/assets/past-papers/paper-hero.jpg',
  benefits: ['Interactive questions (both papers)'],
  paper: {
    board: 'uneb-uce',
    subject: 'mathematics',
    year: 2025,
    title: 'UNEB UCE Mathematics 2025',
    board_name: 'Uganda National Examinations Board',
    exam: 'UCE (S4)',
    subject_name: 'Mathematics',
    level: 'UCE (S4)',
    crest_url: '/api/v1/site/assets/past-papers/paper-crest.jpg',
    flag: '🇺🇬',
    total_marks: 100,
    duration: '2 hours 30 minutes',
    questions: 17,
    files: 'Paper 1, Paper 2, Marking Scheme',
    formulae: ['Pythagoras: c² = a² + b²'],
    question: {
      marks: 10,
      parts: [{ label: '(a)', text: 'Find AC.' }],
      figure_url: '/api/v1/site/assets/past-papers/paper-q1-figure.jpg',
      figure_label: 'Right-angled triangle ABC',
      expected: [{ part: '(a)', value: 10, marks: 5 }],
      solution: ['AC = 10 cm.'],
      hint: 'Pythagoras applies.',
    },
  },
};

describe('paperPageFromApi', () => {
  it('draws the paper with its pictures served from the API', () => {
    const page = paperPageFromApi(api, BASE);
    expect(page.paper.title).toBe('UNEB UCE Mathematics 2025');
    expect(page.paper.year).toBe('2025');
    expect(page.paper.crest).toEqual({ uri: `${BASE}/api/v1/site/assets/past-papers/paper-crest.jpg` });
    expect(page.hero).toEqual({ uri: `${BASE}/api/v1/site/assets/past-papers/paper-hero.jpg` });
    expect(page.sub).toBe('Real exam. Real experience. Real results.');
  });

  it('gives Question 1 its figure, the figure’s words and what earns marks', () => {
    const q = paperPageFromApi(api, BASE).paper.q1;
    expect(q.figure).toEqual({ uri: `${BASE}/api/v1/site/assets/past-papers/paper-q1-figure.jpg` });
    expect(q.figureLabel).toBe('Right-angled triangle ABC');
    expect(q.expected).toEqual([{ part: '(a)', value: 10, marks: 5 }]);
    expect(q.hint).toBe('Pythagoras applies.');
  });

  it('shows the flag when the board has no crest, and no figure when there is none', () => {
    const page = paperPageFromApi({ ...api, paper: { ...api.paper, crest_url: null, question: { ...api.paper.question, figure_url: null } } }, BASE);
    expect(page.paper.crest).toBeNull();
    expect(page.paper.flag).toBe('🇺🇬');
    expect(page.paper.q1.figure).toBeNull();
  });
});

describe('paperCrumbs', () => {
  it('names the board and the exam as the paper is known, then the subject and year', () => {
    const { paper } = paperPageFromApi(api, BASE);
    expect(paperCrumbs(paper)).toEqual(['Past Papers', 'UNEB', 'UCE', 'Mathematics', '2025']);
  });
});

describe('samplePaperPage', () => {
  const sample = {
    sub: 'Real exam.',
    benefits: ['Auto-marking'],
    heroPhoto: 7,
    papers: [
      {
        board: 'kcse', subject: 'mathematics', year: '2024', title: 'KCSE Mathematics 2024', boardName: 'Kenya National Examinations Council', exam: 'KCSE (Form 4)', subjectName: 'Mathematics', crest: null, flag: '🇰🇪', level: 'KCSE (Form 4)', totalMarks: 100, duration: '2 hours 30 minutes', questions: 24, files: 'Paper 1',
        q1: { marks: 3, parts: [{ label: '', text: 'Evaluate.' }], figure: null, figureLabel: '', expected: [{ part: 'Answer', value: -3, marks: 3 }], solution: ['−3.'], hint: 'BODMAS.' },
        formulae: [],
      },
    ],
  };

  it('finds the paper by its address, any letter case', () => {
    const page = samplePaperPage(sample, 'KCSE', 'Mathematics', '2024');
    expect(page?.paper.title).toBe('KCSE Mathematics 2024');
    expect(page?.hero).toBe(7);
    expect(page?.sub).toBe('Real exam.');
    expect(page?.benefits).toEqual(['Auto-marking']);
  });

  it('is nothing for a paper the sample has not got', () => {
    expect(samplePaperPage(sample, 'kcse', 'mathematics', '1999')).toBeNull();
  });
});
