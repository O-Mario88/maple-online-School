/**
 * The design build's Activity of Integration for the sample learner's Mathematics class (docs/curriculum-cbc.md
 * §9, part 5a): one illustrative Maple activity on Fractions, in the API's own shapes. The learner can start it,
 * save a draft, hand it in and then read the sample teacher's assessment, which the design build gives at once so
 * the feedback can be seen; the work is kept until the page is reloaded. The sample curriculum holds no outcomes,
 * so its criteria assess none.
 */
import type { components } from '@/lib/api/schema';

type Activity = components['schemas']['Activity'];
type Attempt = components['schemas']['ActivityAttempt'];
type AttemptInput = components['schemas']['ActivityAttemptInput'];

const ID = 501;
const NOW = '2026-12-01T08:00:00Z';

const descriptors = (further_practice: string, developing: string, demonstrating: string) => ({ further_practice, developing, demonstrating });

const activity: Activity = {
  id: ID,
  kind: 'integration',
  construct: null,
  second_part: null,
  has_second_part: false,
  total_marks: null,
  situation: null,
  hero_picture: '',
  learning_goals: [],
  discussion: 'after_hand_in',
  guidance_draft: null, settings: null, teacher_guide: null, form: null, format: '', follow_up_rule: null, reading: null, video: null, task_details: [],
  follow_up_only: false,
  project: null,
  practical: null,
  title: 'Sharing the borehole water fairly',
  framing: 'Use fractions to decide how a village shares its water each day.',
  class_level_id: 6,
  class_name: 'P6',
  subject_id: 1,
  subject_name: 'Mathematics',
  term_id: null,
  term_name: '',
  scenario:
    'The borehole in Kasubi village gives 600 litres of clean water a day. Eight families share it, and they are not the same size: some have three people, others nine. The village council has asked you to suggest a fair way to share the water.',
  supporting_info: 'Family sizes: 3, 4, 4, 5, 6, 6, 7 and 9 people. A person needs at least 15 litres a day for drinking, cooking and washing.',
  tasks: [
    'Work out how many people share the water in total.',
    'Find each family’s share as a fraction of the 600 litres.',
    'Check that every person gets at least 15 litres.',
    'Recommend a fair plan to the village council and explain why it is fair.',
  ],
  expected_output: 'A short report for the village council with your table of shares and your recommendation.',
  materials: 'Paper, a pencil and a ruler for your table.',
  minutes: 80,
  evidence_kinds: ['data_calculations', 'recommended_solution'],
  teacher_notes: '',
  origin: 'maple',
  school_id: null,
  school_name: '',
  author_name: 'Maple',
  allow_revision: true,
  due_at: '2026-12-12T15:00:00Z',
  status: 'published',
  published_at: NOW,
  updated_at: NOW,
  outcomes_verified: false,
  topics: [{ id: 61, name: 'Fractions' }],
  outcomes: [],
  elements: [{ id: 1, kind: 'generic_skill', code: 'critical-thinking', name: 'Critical thinking and problem solving' }],
  rubric: {
    id: 1,
    title: 'Sharing the borehole water fairly',
    objective: 'Uses fractions to make and explain a fair decision.',
    origin: 'maple_formative',
    moderation_status: 'not_moderated',
    score_grid: null,
    bases: [],
    criteria: [
      {
        id: 11,
        position: 1,
        name: 'Works out the shares',
        competency_id: null,
        competency: '',
        evidence: 'The table of each family’s share and the working.',
        descriptors: descriptors('Some shares are worked out, with help.', 'Most shares are right; some working is missing.', 'Every share is right and the working is clear.'),
        max_marks: 10,
        second_part: false,
        part: '',
        aspect: '' as const,
      },
      {
        id: 12,
        position: 2,
        name: 'Explains a fair plan',
        competency_id: null,
        competency: '',
        evidence: 'The recommendation and the reasons for it.',
        descriptors: descriptors('A plan is given without reasons.', 'A plan is given with some reasons.', 'A fair plan is explained with clear reasons from the numbers.'),
        max_marks: 5,
        second_part: false,
        part: '',
        aspect: '' as const,
      },
    ],
  },
};

let attempt: Attempt | null = null;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const view = () => json({ activity, attempt, guidance: null });
const notHere = () => json({ detail: 'That activity isn’t here, or isn’t yours to open.' }, 404);
const now = () => new Date().toISOString();

/** The sample activity as the Mathematics page lists it, with where the learner is on it. */
export function sampleActivities() {
  return [{ id: ID, title: activity.title, framing: activity.framing, origin: activity.origin, status: activity.status, steps: activity.tasks.length, due_at: activity.due_at, attempt_status: attempt?.status ?? '' }];
}

function read<T>(body: BodyInit | null | undefined): Partial<T> {
  try {
    return JSON.parse(typeof body === 'string' ? body : '{}') as Partial<T>;
  } catch {
    return {};
  }
}

/** The sample teacher's assessment of handed-in work. */
function assess(work: Attempt): Attempt {
  return {
    ...work,
    status: 'assessed',
    assessment: {
      outcome: 'assessed',
      feedback: 'A fair plan, clearly worked out. Next time, show how you checked that everyone gets 15 litres.',
      assessed_at: now(),
      assessor_name: 'Ms. Sarah N.',
      corrected: false,
      scores: null,
      basis_scores: [],
      bases: null,
      criteria: [
        { criterion_id: 11, level: 'demonstrating', marks: 9, comment: 'Every share is right.' },
        { criterion_id: 12, level: 'developing', marks: 3, comment: 'Say why your plan is fair to the largest family.' },
      ],
    },
  };
}

function change(rest: string, method: string, body: BodyInit | null | undefined, work: Attempt): Response {
  if (rest === 'attempt/' && method === 'PUT') {
    if (work.status !== 'in_progress' && work.status !== 'returned') return json({ detail: 'You’ve handed this in.' }, 400);
    const input = read<AttemptInput>(body);
    attempt = { ...work, understanding: input.understanding ?? work.understanding, plan: input.plan ?? '', response: input.response ?? '', evidence: input.evidence ?? {}, self_assessment: input.self_assessment ?? {}, saved_at: now(), revision: work.revision + 1 };
    return view();
  }
  if (rest === 'attempt/submit/' && method === 'POST') {
    if (activity.evidence_kinds.some((k) => !work.evidence[k]?.text)) return json({ detail: 'Add every kind of evidence before you hand it in.' }, 400);
    const handed = { work: null, files: [], number: work.submissions + 1, revision: work.revision + 1, understanding: work.understanding, plan: work.plan, response: work.response, evidence: work.evidence, self_assessment: work.self_assessment, submitted_at: now() };
    attempt = assess({ ...work, status: 'submitted', submissions: handed.number, submitted_at: handed.submitted_at, revision: handed.revision, handed_in: [...work.handed_in, handed] });
    return view();
  }
  if (rest === 'attempt/reflection/' && method === 'PUT') {
    attempt = { ...work, reflection: read<{ reflection: string }>(body).reflection ?? '', revision: work.revision + 1 };
    return view();
  }
  return notHere();
}

/** The sample's answer for an address under the Mathematics class's activities ("activities/…"), or null for any other. */
export function sampleActivityResponse(rest: string, method: string, body: BodyInit | null | undefined): Response | null {
  const m = /^activities\/(\d+)\/(.*)$/.exec(rest);
  if (!m) return null;
  if (Number(m[1]) !== ID) return notHere();
  const tail = m[2];
  if (tail === '' && method === 'GET') return view();
  if (tail === 'attempt/' && method === 'POST') {
    attempt ??= { id: 1, status: 'in_progress', revision: 0, verification: null, work: null, second_answers: [], understanding: '', plan: '', response: '', evidence: {}, self_assessment: {}, reflection: '', submissions: 0, started_at: now(), saved_at: now(), second_response: '', second_handed_in_at: null, submitted_at: null, assessment: null, handed_in: [], files: [] };
    return view();
  }
  return attempt ? change(tail, method, body, attempt) : notHere();
}
