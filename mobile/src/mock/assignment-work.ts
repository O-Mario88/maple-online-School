/** Sample data for the learner Assignment Workspace ("Designing a school garden", approved 20 Dec 2026). */
import { photos } from './photos';

const w = (n: string): number => photos.work[n];

export interface WorkStep {
  readonly title: string;
  readonly body: string;
  readonly icon?: 'ruler' | 'chart' | 'mic';
}

export interface WorkCheckItem {
  readonly key: string;
  readonly title: string;
  readonly sub: string;
  readonly done: boolean;
}

export interface WorkSubmitFile {
  readonly id: string;
  readonly name: string;
  readonly size: string;
  readonly kind: 'text' | 'image' | 'video' | 'other';
}

export const assignmentWork = {
  id: 'a5',
  crumbs: ['Assignments', 'Maths'],
  phoneCrumbs: ['Assignments', 'Maths'],
  title: 'Designing a school garden',
  due: 'Due today · 23:59',
  dueLong: 'Today · 23:59',
  sub: 'S3 · Mathematics · Quadratic equations',
  kind: 'Activity of Integration',
  scenario: 'A school has 40 m of fencing for a rectangular garden. Which dimensions give the greatest area?',
  competency: 'Apply a mathematical model to a real situation.',
  competencyTag: 'Problem solving',
  competencyTags: ['Application', 'Problem solving'] as readonly string[],
  diagram: w('garden-diagram'),
  graph: w('parabola-graph'),
  domains: ['knowledge', 'skills', 'values'] as const,
  skills: ['computation', 'critical', 'communication'] as const,
  steps: [
    {
      title: '1. Model the garden',
      body: 'Define length and width.',
      icon: 'ruler',
    },
    {
      title: '2. Find maximum area',
      body: 'Plot the quadratic function.',
      icon: 'chart',
    },
    {
      title: '3. Explain your solution',
      body: 'Record up to 60 seconds.',
      icon: 'mic',
    },
  ] as readonly WorkStep[],
  scenarioTasks: [
    {
      title: '1. Write the area function',
      body: 'Use half the perimeter to express width in terms of length.',
      icon: 'ruler',
    },
    {
      title: '2. Plot the curve',
      body: 'Identify the turning point and interpret its coordinates.',
      icon: 'chart',
    },
    {
      title: '3. Explain your reasoning',
      body: 'Record your viva in 60 seconds or less.',
      icon: 'mic',
    },
  ] as readonly WorkStep[],
  instructions: [
    'Model the garden: Define length and width.',
    'Find maximum area: Plot the quadratic function.',
    'Explain your solution: Record up to 60 seconds.',
  ],
  questions: [
    'Use half the perimeter to express width in terms of length.',
    'Identify the turning point and interpret its coordinates.',
    'Record your viva in 60 seconds or less.',
  ],
  resources: [
    { title: 'Worked example', meta: 'Quadratics · 06:24', icon: w('res-video'), action: 'Watch' },
    { title: 'Worksheet', meta: 'PDF · 240 KB', icon: w('res-pdf'), action: 'Download' },
    { title: 'Class chat', meta: 'Ask your teacher', icon: w('res-chat'), action: 'Open Chat' },
  ],
  editor: [
    '# Solution: Designing a school garden',
    '## 1. Model the garden',
    'Let the length of the garden be x metres and the width be (20 − x) metres. Since the total fencing is 40 m,',
    '$$ 2x + 2(20 − x) = 40   ⇒   x + (20 − x) = 20.',
    'The area of the garden is',
    '$$ A(x) = x(20 − x) = 20x − x².',
    '',
    '## 2. Find the maximum area',
    'A(x) = −x² + 20x is a quadratic function with a < 0, so it has a maximum at its vertex.',
    'The x-coordinate of the vertex is',
    '$$ x = -b/2a = -20/2(-1) = 10.',
    'The maximum area is',
    '$$ A(10) = 10(20 − 10) = 100 m².',
    '',
    '## 3. Explain your solution',
    'The function A(x) = −x² + 20x is an inverted parabola, so its maximum value occurs at the vertex (10, 100). This means the area is greatest when x = 10 m, giving the other dimension 20 − x = 10 m. Hence, the garden is a square with side 10 m, and the maximum area is 100 m².',
  ].join('\n'),
  finalAnswer: 'The dimensions that maximise the area are 10 m × 10 m (maximum area 100 m²).',
  codeLanguage: 'Python 3',
  codeFilename: 'main.py',
  code: [
    '# Find the largest garden',
    'def area(x):',
    '    return x * (20 - x)',
    '',
    'best = max(range(1, 20), key=area)',
    'print(best, area(best))',
  ].join('\n'),
  expectedOutput: '10   100',
  expectedOutputHint: 'Check that both sides add up to 20 metres.',
  checklist: [
    { key: 'model', title: 'Model the garden', sub: '', done: true },
    { key: 'max_area', title: 'Find maximum area', sub: '', done: true },
    { key: 'explain', title: 'Explain your solution', sub: '', done: true },
    { key: 'viva', title: 'Record viva', sub: 'Up to 60 seconds', done: false },
  ] as readonly WorkCheckItem[],
  submitFiles: [
    { id: 'f1', name: 'Garden solution', size: 'Text · Saved', kind: 'text' },
    { id: 'f2', name: 'Working pages', size: '2 scans · 1.8 MB', kind: 'image' },
    { id: 'f3', name: 'Garden plan.pdf', size: '420 KB · Uploaded', kind: 'other' },
  ] as readonly WorkSubmitFile[],
  pages: [w('page-1'), w('page-2')],
  viva: { frame: w('viva'), seconds: 0, max: 60 },
  vivaTips: [
    'Explain how the perimeter led to your equation. Why does the vertex give the largest area?',
    'Speak clearly and keep your answer under 60 seconds.',
  ],
  fileIcons: { text: w('file-text'), image: w('file-image'), video: w('file-video') },
  attempts: { used: 0, max: 2 },
  assessment: 'RACE rubric',
  countsToward: '10%',
  weight: '10%',
  status: 'draft' as 'draft' | 'submitted' | 'graded' | 'assigned',
  receiptCode: '',
  submittedAtLabel: '',
};
