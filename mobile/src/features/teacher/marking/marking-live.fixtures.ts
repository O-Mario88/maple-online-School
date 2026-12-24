/** API answers the marking workspace's tests share: one activity with two criteria, its class queue and one learner's work. */
import type { components } from '@/lib/api/schema';

export type ApiQueue = components['schemas']['ActivityClassQueue'];
export type ApiRow = components['schemas']['ActivityQueueRow'];
export type ApiAttempt = components['schemas']['StaffActivityAttempt'];

export const BASE = 'http://api.test';

export const criterion = (id: number, name: string, max: number | null, competency = '') => ({
  id,
  position: id,
  name,
  competency_id: competency ? id : null,
  competency,
  evidence: `What ${name} looks for.`,
  descriptors: { further_practice: 'Not yet shown.', developing: 'Shown in part.', demonstrating: 'Shown.' },
  max_marks: max,
  second_part: false,
});

export const activity = {
  id: 18,
  kind: 'integration',
  title: 'Starting a School Business',
  class_name: 'S1',
  subject_name: 'Mathematics',
  topics: [{ id: 4, name: 'Business Arithmetic' }],
  tasks: ['Find the cost of each option.', 'Recommend a business.'],
  total_marks: 9,
  hero_picture: '/api/v1/site/assets/activity/act-hero-stall.png',
  rubric: { criteria: [criterion(53, 'Understanding', 3), criterion(55, 'Calculations', 6, 'Calculate profit and loss.')] },
  second_part: {
    prompt: 'Transport now costs more.',
    detail: {
      intro: 'Transport for beans has increased.',
      questions: [
        { kind: 'text', prompt: 'Which calculations will change?', placeholder: '', fields: [], options: [] },
        { kind: 'figures', prompt: 'Recalculate the profit.', placeholder: '', fields: [{ key: 'profit', label: 'Profit (UGX)' }], options: [] },
        { kind: 'choice', prompt: 'Keep your recommendation?', placeholder: '', fields: [], options: ['Yes', 'No'] },
      ],
    },
  },
} as unknown as ApiQueue['activity'];

export const row = (over: Partial<ApiRow>): ApiRow => ({ learner: 76, name: 'Ronald Ochieng', photo: '', class_id: 49, class_name: 'Mathematics', status: 'awaiting', attempt_id: 36, submissions: 1, submitted_at: '2026-12-24T17:10:52+03:00', score: null, max: null, ...over });

export const queue = (rows: ApiRow[]): ApiQueue => ({ activity, results: rows });

export const attempt = (over: Partial<ApiAttempt> = {}): ApiAttempt =>
  ({
    id: 36,
    status: 'submitted',
    learner: 76,
    learner_name: 'Ronald Ochieng',
    activity,
    understanding: 'Compare maize and beans.',
    plan: 'A table.',
    response: 'plain',
    reflection: '',
    submissions: 1,
    work: {
      step: 'reflect',
      understand: { task: 'Compare maize and beans.', information: 'UGX 400,000; whole bags only.' },
      plan: { strategies: ['table'], why: 'I’ll compare in a table.', steps: ['Cost per bag.'], prediction: 'Beans may win.' },
      solve: { answers: ['Maize: 85,000.\nBeans: 110,000.', 'Beans.'], changes: [], checks: [] },
      reflect: { sense: 'Yes, within budget.', assumptions: 'Every bag is sold.' },
    },
    second_answers: [
      { text: 'Only the beans.', figures: {}, choice: '' },
      { text: '', figures: { profit: '45,000' }, choice: '' },
      { text: 'Maize now earns more.', figures: {}, choice: 'No' },
    ],
    second_handed_in_at: '2026-12-24T18:00:00+03:00',
    submitted_at: '2026-12-24T17:10:52+03:00',
    assessment: null,
    assessments: [],
    follow_ups: [],
    follow_up_of: null,
    working: [
      { part: 'solve.0', line: 0, task: 0, text: 'Maize: 85,000.', highlighted: false, mark: null, comments: [] },
      { part: 'solve.0', line: 1, task: 0, text: 'Beans: 110,000.', highlighted: true, mark: 'cross', comments: [{ id: 1, text: 'Add transport.', author_name: 'Mr Kato', written_at: '2026-12-25T09:00:00+03:00' }] },
      { part: 'solve.1', line: 0, task: 1, text: 'Beans.', highlighted: false, mark: null, comments: [] },
    ],
    ...over,
  }) as unknown as ApiAttempt;

export const assessed = (marks: [number, number], more: Partial<ApiAttempt> = {}) =>
  attempt({
    status: 'assessed',
    assessment: {
      outcome: 'assessed',
      corrected: false,
      feedback: 'Divide by the full cost.',
      assessed_at: '2026-12-25T10:00:00+03:00',
      assessor_name: 'Mr Daniel Kato',
      criteria: [
        { criterion_id: 53, level: 'demonstrating', marks: marks[0], comment: 'All the limits.' },
        { criterion_id: 55, level: 'developing', marks: marks[1], comment: '' },
      ],
      scores: null,
      basis_scores: [],
      bases: null,
    },
    assessments: [{ id: 1, outcome: 'assessed', feedback: '', assessed_at: '2026-12-25T10:00:00+03:00', assessor_name: 'Mr Daniel Kato', correction_reason: '', correction_kind: '', superseded: false, score: marks[0] + marks[1], max: 9 }],
    ...more,
  } as Partial<ApiAttempt>);
