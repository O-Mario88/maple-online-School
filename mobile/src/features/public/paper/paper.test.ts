import type { components } from '@/lib/api/schema';

import { paperPageFromApi, samplePaperPage } from './paper';

type ApiPaper = components['schemas']['SitePastPaper'];

const BASE = 'http://localhost:8088';

const api: ApiPaper = {
  sub: 'Real exam. Real experience. Real results.',
  hero_url: '/api/v1/site/assets/past-papers/paper-hero.jpg',
  benefits: ['Interactive questions (both papers)'],
  boards: [
    { label: 'KCSE (Kenya)', href: '/past-papers/kcse/mathematics/2024', active: false },
    { label: 'UNEB (Uganda)', href: '/past-papers/uneb-uce/mathematics/2025', active: true },
    { label: 'Elsewhere', href: 'https://example.com/papers', active: false },
  ],
  subjects: [
    { label: 'Biology', href: '/past-papers/uneb-uce/biology/2024', active: false },
    { label: 'Mathematics', href: '/past-papers/uneb-uce/mathematics/2025', active: true },
  ],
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

  it('links boards and subjects only to past paper pages', () => {
    const page = paperPageFromApi(api, BASE);
    expect(page.boards.map((b) => b.href)).toEqual(['/past-papers/kcse/mathematics/2024', '/past-papers/uneb-uce/mathematics/2025', null]);
    expect(page.boards.filter((b) => b.active).map((b) => b.label)).toEqual(['UNEB (Uganda)']);
    expect(page.subjects).toEqual([
      { label: 'Biology', href: '/past-papers/uneb-uce/biology/2024', active: false },
      { label: 'Mathematics', href: '/past-papers/uneb-uce/mathematics/2025', active: true },
    ]);
  });

  it('has no video lessons: none are linked to a paper yet', () => {
    expect(paperPageFromApi(api, BASE).videos).toEqual([]);
  });
});

describe('samplePaperPage', () => {
  const sample = {
    sub: 'Real exam.',
    boards: [
      { label: 'UNEB (Uganda)', href: '/past-papers/uneb-uce/mathematics/2025' },
      { label: 'KCSE (Kenya)', href: '/past-papers/kcse/mathematics/2024' },
    ],
    subjects: ['Mathematics', 'English'],
    benefits: ['Auto-marking'],
    heroPhoto: 7,
    videos: [{ title: 'Pythagoras', length: '12:34', meta: 'Mathematics · S4', photo: 8 }],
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
    expect(page?.videos).toHaveLength(1);
  });

  it('marks the paper’s board and subject, linking only subjects the board has a paper in', () => {
    const page = samplePaperPage(sample, 'kcse', 'mathematics', '2024');
    expect(page?.boards.filter((b) => b.active).map((b) => b.label)).toEqual(['KCSE (Kenya)']);
    expect(page?.subjects).toEqual([
      { label: 'Mathematics', href: '/past-papers/kcse/mathematics/2024', active: true },
      { label: 'English', href: null, active: false },
    ]);
  });

  it('is nothing for a paper the sample has not got', () => {
    expect(samplePaperPage(sample, 'kcse', 'mathematics', '1999')).toBeNull();
  });
});
