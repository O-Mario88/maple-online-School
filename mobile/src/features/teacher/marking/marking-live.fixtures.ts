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
  part: '',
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

export const row = (over: Partial<ApiRow>): ApiRow => ({ learner: 76, name: 'Ronald Ochieng', photo: '', class_id: 49, class_name: 'Mathematics', stream: '', status: 'awaiting', attempt_id: 36, submissions: 1, submitted_at: '2026-12-24T17:10:52+03:00', score: null, max: null, ...over });

export const queue = (rows: ApiRow[]): ApiQueue => ({ activity, results: rows, assistant: false });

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
    files: [],
    suggestion: null,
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
    follow_up_plan: null,
    history: [],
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

export type ApiPlanView = components['schemas']['ActivityFollowUpPlanView'];
export type ApiPlan = components['schemas']['ActivityFollowUpPlan'];

export const BOOK = 'item:0b2f6a1e-6f0c-4f55-9a0e-0d6a8d1f0c11';
export const TASK = 'task:19';

/** A follow-up plan as the API keeps it; a draft unless told otherwise. */
export const plan = (over: Partial<ApiPlan> = {}): ApiPlan => ({
  id: 5,
  status: 'draft',
  subtopic: 'Percentage profit',
  difficulty: 'Divides by sales, not by cost.',
  intervention: 'Targeted revision and independent practice',
  kinds: ['book', 'independent_reassessment'],
  priority: 'high',
  compulsory: false,
  resources: [BOOK, TASK],
  starts_on: '2026-12-26',
  due_on: '2026-12-29',
  reassess_on: '2026-12-30',
  retention_on: null,
  success_criteria: ['Use the cost as the denominator.'],
  learner_message: 'Read pages 42 to 47, then try the task.',
  parent_guidance: 'Ask how transport changes profit.',
  notices: ['notify_learner', 'learning_plan', 'notify_parent'],
  items: [],
  scheduled_at: null,
  cancelled_at: null,
  cancel_reason: '',
  ...over,
});

/** What the API answers for a piece of assessed work: the gap, what fits it, and the plan that stands. */
export const planView = (over: Partial<ApiPlanView> = {}): ApiPlanView => ({
  gap: { learner_name: 'Ronald Ochieng', subject: 'Mathematics', topics: ['Business Arithmetic'], percent: 78, outcome: { competency_id: 55, description: 'Calculate profit and loss.', level: 'developing' } },
  candidates: [
    { ref: BOOK, kind: 'book', title: 'Business Arithmetic, pages 42–47', minutes: 15, why: 'Explains expenditure.' },
    { ref: 'exercise:7', kind: 'exercise', title: 'Profit and Loss Exercise', minutes: 15, why: 'On Business Arithmetic.' },
    { ref: 'squad:5', kind: 'squad', title: 'Business Arithmetic 5', minutes: 15, why: 'The class’s squad for Mathematics.' },
    { ref: TASK, kind: 'task', title: 'Stocking the school canteen', minutes: null, why: 'An unseen task on the same outcome.' },
  ],
  plan: null,
  ...over,
});

/** A follow-up of the work as staff read it. */
export const followUp = (id: number, status: string, more: Record<string, unknown> = {}) => ({
  id,
  purpose: 'transfer',
  activity: { id: 19, title: 'Stocking the school canteen', kind: 'integration' },
  source: { id: 18, title: 'Starting a School Business', kind: 'integration' },
  opens_at: '2026-12-30T00:00:00+03:00',
  due_at: '2027-01-06T00:00:00+03:00',
  status,
  completed_at: null,
  result: null,
  source_attempt_id: 36,
  attempt_id: null,
  cancelled_at: null,
  cancel_reason: '',
  planned: false,
  comparison: null,
  decision: '',
  decided_at: null,
  ...more,
});

export type ApiIndependence = components['schemas']['ActivityIndependence'];
type ApiOutcome = ApiIndependence['outcomes'][number];

/** A measure as the analytics write it: nothing to divide by reads insufficient evidence, never zero. */
export const measure = (numerator: number, denominator: number) => ({
  numerator,
  denominator,
  rate: denominator > 0 ? numerator / denominator : null,
  status: denominator > 0 ? ('measured' as const) : ('insufficient_evidence' as const),
  definition: '',
});

/** One outcome's measures: independent success, transfer, strategy recovery and retention, each as [done, of]. */
export const outcomeMeasures = (id: number, description: string, m: { own?: [number, number]; transfer?: [number, number]; recovery?: [number, number]; retention?: [number, number] } | null): ApiOutcome => ({
  competency_id: id,
  description,
  evidence: m ? { assessed: 3, independent: 1, guided: 1, unknown: 1 } : null,
  last_evidence_on: m ? '2026-12-11' : null,
  measures: m
    ? {
        independent_success: measure(...(m.own ?? [0, 0])),
        transfer: measure(...(m.transfer ?? [0, 0])),
        strategy_recovery: measure(...(m.recovery ?? [0, 0])),
        retention: measure(...(m.retention ?? [0, 0])),
        follow_up_coverage: measure(0, 0),
      }
    : null,
  independent_application_observed: false,
});

export const independence = (outcomes: ApiOutcome[], work: ApiIndependence['work'] = []): ApiIndependence => ({
  calculation_version: 'independence-pilot-2026-12',
  refreshed_at: outcomes.some((o) => o.measures) ? '2026-12-24T18:27:25+03:00' : null,
  current_to: null,
  awaiting: false,
  outcomes,
  work,
});

/** A follow-up's comparison as the server sends it: each side as [marks, max, percent, support]. */
export const comparison = (first: [number, number, number, string], after: [number, number, number, string], criteria: [string, number, number][] = []) => ({
  first: { marks: first[0], max: first[1], percent: first[2], support: first[3] },
  follow_up: { marks: after[0], max: after[1], percent: after[2], support: after[3] },
  criteria: criteria.map(([name, first_percent, follow_up_percent]) => ({ name, first_percent, follow_up_percent })),
});
