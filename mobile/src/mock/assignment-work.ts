/** Sample data for the learner Assignment Workspace ("Designing a school garden", approved 20 Dec 2026). */
import { photos } from './photos';

const w = (n: string): number => photos.work[n];

export interface WorkStep {
  readonly title: string;
  readonly body: string;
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
  crumbs: ['Assignments', 'Mathematics'],
  phoneCrumbs: ['Assignments', 'Mathematics'],
  title: 'Designing a school garden',
  due: 'Due today 23:59',
  dueLong: 'Today · 23:59',
  sub: 'S3 · Mathematics · Quadratic equations',
  kind: 'Activity of Integration',
  scenario: 'A rectangular school garden has 40 m of fencing. What dimensions maximise its area?',
  competency: 'Apply mathematical ideas to model a real-life situation, solve the problem and communicate the solution clearly.',
  competencyTag: 'Problem solving',
  diagram: w('garden-diagram'),
  graph: w('parabola-graph'),
  domains: ['knowledge', 'skills', 'values'] as const,
  skills: ['computation', 'critical', 'communication'] as const,
  steps: [
    {
      title: 'Model the garden',
      body: 'Let the length be x m and the width be (20 − x) m using the 40 m of fencing.',
    },
    {
      title: 'Find maximum area',
      body: 'Form the area function and determine the dimensions that give the maximum area.',
    },
    {
      title: 'Explain your solution',
      body: 'Clearly show your workings, the key features of the graph (or algebra), and state the final answer with units.',
    },
  ] as readonly WorkStep[],
  instructions: [
    'Model the garden: Let the length be x m and the width be (20 − x) m using the 40 m of fencing.',
    'Find maximum area: Form the area function and determine the dimensions that give the maximum area.',
    'Explain your solution: Clearly show your workings, the key features of the graph (or algebra), and state the final answer with units.',
  ],
  questions: [
    'Define variables for the length and width of the rectangular garden using 40 m of fencing.',
    'Form the quadratic area function A(x) = x(20 − x) and find its vertex.',
    'Explain why the vertex gives the maximum area and state the final dimensions with units.',
  ],
  resources: [
    { title: 'Lesson video:', meta: 'Quadratic equations (maximum and minimum)', icon: w('res-video'), action: 'Watch' },
    { title: 'Worksheet:', meta: 'Designing a school garden (questions and guide)', icon: w('res-pdf'), action: 'Download' },
    { title: 'Class chat', meta: 'Ask questions, share ideas and get support.', icon: w('res-chat'), action: 'Open Chat' },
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
  code: '',
  checklist: [
    { key: 'model', title: 'Model the garden correctly', sub: 'Define variables and form the area function.', done: true },
    { key: 'max_area', title: 'Find the maximum area', sub: 'Determine the vertex and the maximum area.', done: true },
    { key: 'explain', title: 'Explain your solution', sub: 'Show clear workings, key features and the final answer.', done: true },
    { key: 'viva', title: 'Record viva', sub: 'Explain your approach in 60 seconds or less.', done: false },
  ] as readonly WorkCheckItem[],
  submitFiles: [
    { id: 'f1', name: 'Solution – Designing a school garden.docx', size: '236 KB', kind: 'text' },
    { id: 'f2', name: 'Scanned pages (workings).pdf', size: '1.8 MB', kind: 'image' },
  ] as readonly WorkSubmitFile[],
  pages: [w('page-1'), w('page-2'), w('page-3')],
  viva: { frame: w('viva'), seconds: 0, max: 60 },
  vivaTips: ['Explain your approach and why x = 10 m gives the maximum area', 'Speak clearly (60 seconds or less)', 'You can re-record if needed', 'Shows this is your own work'],
  fileIcons: { text: w('file-text'), image: w('file-image'), video: w('file-video') },
  attempts: { used: 0, max: 2 },
  assessment: 'RACE rubric',
  countsToward: '10%',
  weight: '10%',
  status: 'draft' as 'draft' | 'submitted' | 'graded' | 'assigned',
};
