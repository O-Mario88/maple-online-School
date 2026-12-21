/**
 * Sample data for the learner's Assignment Workspace ("Designing a school garden"), from Edwin's reference of
 * 21 Dec 2026. The writing uses the marks of lib/solution-text.ts. api/cmd/seed-design stores it all.
 */
import { photos } from './photos';

const w = (n: string): number => photos.work[n];

export const assignmentWork = {
  id: 'a5',
  title: 'Designing a school garden',
  subject: 'Mathematics',
  topic: 'Quadratic equations',
  subtitle: 'S3 · Mathematics · Quadratic equations',
  kind: 'Activity of Integration',
  scenario: 'A rectangular school garden has 40 m of fencing. What dimensions maximise its area?',
  steps: [
    { title: 'Model the garden', body: 'Let the length be $x$ m and the width be $(20 − x)$ m using the 40 m of fencing.' },
    { title: 'Find maximum area', body: 'Form the area function and determine the dimensions that give the maximum area.' },
    { title: 'Explain your solution', body: 'Clearly show your workings, the key features of the graph (or algebra), and state the final answer with units.' },
  ],
  competency: 'Apply mathematical ideas to model a real-life situation, solve the problem and communicate the solution clearly.',
  competencyTag: 'Problem solving',
  heroBlueprint: w('hero-blueprint'),
  diagram: w('garden-diagram'),
  graph: w('parabola-graph'),
  /** opens: the learner's own video lesson by its title, the stored worksheet, or their maths squad's chat. */
  resources: [
    { title: 'Lesson video:', meta: 'Quadratic equations (maximum and minimum)', action: 'Watch', opens: { lesson: 'Quadratic Functions – Graphs and Properties' } },
    { title: 'Worksheet:', meta: 'Designing a school garden (questions and guide)', action: 'Download', opens: { file: w('worksheet') } },
    { title: 'Class chat', meta: 'Ask questions, share ideas and get support.', action: 'Open Chat', opens: { squad: 'o-level-maths-crew' } },
  ],
  solution: [
    '# Solution: Designing a school garden',
    '## 1. Model the garden',
    'Let the length of the garden be $x$ metres and the width be $(20 − x)$ metres. Since the total fencing is 40 m,',
    '$$ 2x + 2(20 − x) = 40\u2003⇒\u2003x + (20 − x) = 20.',
    'The area of the garden is',
    '$$ A(x) = x(20 − x) = 20x − x^{2}.',
    '![Graph of the area against the length](graph)',
    '## 2. Find the maximum area',
    '$A(x) = −x^{2} + 20x$ is a quadratic function with $a < 0$, so it has a maximum at its vertex.',
    'The $x$-coordinate of the vertex is',
    '$$ x = \\frac{−b}{2a} = \\frac{−20}{2(−1)} = 10.',
    'The maximum area is',
    '$$ A(10) = 10(20 − 10) = 100 m^{2}.',
    '## 3. Explain your solution',
    'The function $A(x) = −x^{2} + 20x$ is an inverted parabola, so its maximum value occurs at the vertex $(10, 100)$. This means the area is greatest when $x = 10$ m, giving the other dimension $20 − x = 10$ m. Hence, the garden is a square with side 10 m, and the maximum area is 100 m^{2}.',
  ].join('\n'),
  finalAnswer: 'The dimensions that maximise the area are 10 m × 10 m (maximum area 100 m^{2}).',
  codeLanguage: 'Python 3',
  codeFilename: 'main.py',
  code: ['# Find the largest garden', 'def area(x):', '    return x * (20 - x)', '', 'best = max(range(1, 20), key=area)', 'print(best, area(best))'].join('\n'),
  expectedOutput: '10 100',
  expectedOutputHint: 'Check that both sides add up to 20 metres.',
  checklist: [
    { key: 'model', title: 'Model the garden correctly', sub: 'Define variables and form the area function.', done: true },
    { key: 'max_area', title: 'Find the maximum area', sub: 'Determine the vertex and the maximum area.', done: true },
    { key: 'explain', title: 'Explain your solution', sub: 'Show clear workings, key features and the final answer.', done: true },
    { key: 'viva', title: 'Record viva', sub: 'Explain your approach in 60 seconds or less.', done: false },
  ],
  /** The two pages of workings he photographed, and what the API makes of them and of what he typed. */
  pages: [w('page-1'), w('page-2')],
  files: [
    { key: 'solution', name: 'Solution – Designing a school garden.docx', kind: 'text' as const, sizeBytes: 241_664, pages: 0 },
    { key: 'scans', name: 'Scanned pages (workings).pdf', kind: 'image' as const, sizeBytes: 1_887_437, pages: 2 },
  ],
  viva: {
    maxSeconds: 60,
    tips: ['How the 40 m of fencing gives a width of 20 − x metres.', 'Why the vertex (10, 100) gives the greatest area.', 'The final dimensions, with their units.'],
  },
  attempts: { used: 0, max: 2 },
  assessment: 'RACE rubric',
  weight: '10%',
};
