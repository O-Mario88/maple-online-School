/**
 * The design build's Subject Library (GET /api/v1/learner/subjects/ and /{key}/) for the sample learner,
 * Amina (Primary 6, Kampala Hill School): her Mathematics class, then the other subjects she chose. Lesson
 * and book ids are the sample's, so a card opens the sample lesson player or reader. A topic
 * (/{key}/topics/{topic}/) has the sample's lessons and books on it; nobody has reviewed them and the sample
 * curriculum holds no outcomes, so it shows no alignment, outcome or past paper question. The past papers
 * (GET /api/v1/learner/practice-papers/) are the sample's own past papers, so a subject lists those of the
 * PLE in it. The Mathematics class has one illustrative Activity of Integration (./subject-activities).
 */
import type { components } from '@/lib/api/schema';

import { learnerAccount } from './learner-account';
import { sampleActivities, sampleActivityResponse } from './subject-activities';
import { pastPapers } from './learner';

const P6 = { id: 6, name: 'P6', board: 'uneb-ple' };
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const CLASS = 12;
const MATHS = 1;

const subject = (name: string, i: number) => ({
  key: i === 0 ? `class-${CLASS}` : `subject-${i + 1}`,
  name,
  slug: slug(name),
  subject: i + 1,
  class: i === 0 ? CLASS : null,
  level: P6,
  topics: i === 0 ? 3 : 0,
  resources: i === 0 ? 2 : 0,
  kinds: (i === 0 ? { textbook: 2 } : {}) as Record<string, number>,
  lessons: i === 0 ? 3 : 0,
  done: i === 0 ? 1 : 0,
  // The sample's one activity is on Fractions (./subject-activities).
  activities: i === 0 ? 1 : 0,
  exercises: 0,
  latest_topic: i === 0 ? 'Fractions' : '',
});

const SUBJECTS = learnerAccount.chosen.map(subject);

const library = {
  context: { ready: true, curriculum: 'UNEB', country: 'UG', levels: [P6], schools: [learnerAccount.profile.school] },
  subjects: SUBJECTS,
  totals: { subjects: SUBJECTS.length, resources: 2, lessons: 3 },
};

const resource = (id: string, title: string, content_type: string, topic: number, topic_name: string) => ({
  id,
  title,
  description: '',
  content_type,
  topic,
  topic_name,
  duration_seconds: null,
  cover: null,
  published_at: '2026-11-20T08:00:00Z',
});

const mathsPage = {
  subject: SUBJECTS[0],
  topics: [
    { id: 61, name: 'Fractions' },
    { id: 62, name: 'Decimals' },
    { id: 63, name: 'Measurement' },
  ],
  lessons: [
    { id: 1, title: 'Adding Fractions with Unlike Denominators', topic: 61, seconds: 1080, done: true },
    { id: 2, title: 'Converting Fractions to Decimals', topic: 62, seconds: 960, done: false },
    { id: 3, title: 'Perimeter and Area', topic: 63, seconds: 1200, done: false },
  ],
  resources: [resource('fractions', 'Fractions and Decimals', 'textbook', 61, 'Fractions'), resource('p6-maths', 'Primary Mathematics Learner’s Book 6', 'textbook', 62, 'Decimals')],
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** The sample's past papers as the practice papers list gives them; every one opens the sample exam. */
const practicePapers = {
  papers: pastPapers.map((p, i) => ({
    id: i + 1,
    board: `uneb-${p.exam.toLowerCase()}`,
    subject: slug(p.subject),
    year: p.year,
    paper: p.paper,
    exam: p.exam,
    subject_name: p.subject,
    title: `${p.exam} ${p.subject} ${p.year}`,
    section: '',
    minutes: p.minutes,
    questions: p.questions.length,
    saved: false,
    label: 'unclassified',
  })),
};

type Progress = components['schemas']['LearnerProgress'];
type SubjectProgress = components['schemas']['LearnerSubjectProgressPage'];

const NO_PRACTICE = { of: 0, tried: 0, secure: 0, developing: 0, gap: 0 };
const NO_OUTCOMES = { of: 0, demonstrating: 0, developing: 0, further_practice: 0 };
const HANDED_IN = ['submitted', 'assessed'];

/** Each Mathematics topic's share of the sample: its lessons (watched or not), its books, and the activity on it. */
function mathsTopics(): SubjectProgress['topics'] {
  const [work] = sampleActivities();
  const handedIn = HANDED_IN.includes(work.attempt_status) ? 1 : 0;
  return mathsPage.topics.map((t) => {
    const lessons = mathsPage.lessons.filter((l) => l.topic === t.id);
    const books = mathsPage.resources.filter((r) => r.topic === t.id);
    // The sample's one activity is on Fractions (./subject-activities).
    const activities = t.id === 61 ? { done: handedIn, of: 1 } : { done: 0, of: 0 };
    const coverage = { done: lessons.filter((l) => l.done).length, of: lessons.length + books.length };
    return { ...t, coverage, activities, practice: NO_PRACTICE, outcomes: NO_OUTCOMES, learning_outcomes: [] };
  });
}

const total = (topics: SubjectProgress['topics'], key: 'coverage' | 'activities') =>
  topics.reduce((sum, t) => ({ done: sum.done + t[key].done, of: sum.of + t[key].of }), { done: 0, of: 0 });

/** One subject's measures: Mathematics from its topics; the sample has nothing on the others. */
function subjectProgress(found: (typeof SUBJECTS)[number]): SubjectProgress {
  const topics = found.key === mathsPage.subject.key ? mathsTopics() : [];
  return {
    subject: found,
    curriculum: '',
    coverage: total(topics, 'coverage'),
    activities: total(topics, 'activities'),
    practice: NO_PRACTICE,
    outcomes: NO_OUTCOMES,
    constructs: null,
    topics,
  };
}

/**
 * The sample learner's Progress (GET /api/v1/learner/progress/): only what the sample holds. Its curriculum has no
 * outcomes and no teacher has assessed anything, so nothing is recommended, evidenced or named as a curriculum.
 */
function progress(): Progress {
  const [work] = sampleActivities();
  const state = work.attempt_status === 'in_progress' ? 'in_progress' : 'not_started';
  const toDo: Progress['to_do'] = HANDED_IN.includes(work.attempt_status)
    ? []
    : [{ kind: 'integration', activity_id: work.id, title: work.title, subject_key: mathsPage.subject.key, subject_name: mathsPage.subject.name, due_at: work.due_at, state }];
  return {
    context: library.context,
    curriculum: '',
    subjects: SUBJECTS.map((x) => {
      const { constructs: _c, topics: _t, ...measures } = subjectProgress(x);
      return measures;
    }),
    to_do: toDo,
    feedback: [],
    recommendations: [],
    skills: [],
  };
}

/** The sample learner's promotion readiness (GET /api/v1/learner/promotion/): early in the year, with little marked yet. */
function promotion(): components['schemas']['PromotionStanding'] {
  return {
    kind: 'school',
    level: P6.name,
    next: 'P7',
    targets: { average: 60, outcomes: 70, compulsory: 40, projects: 100, assessments: 100 },
    average: null,
    outcomes: { met: 0, of: 0 },
    compulsory: [],
    critical: [],
    projects: { met: 0, of: 0 },
    assessments: { met: 0, of: 0 },
    standing: 'not_enough',
    work: [],
    decision: null,
    progression: null,
  };
}

/** The sample's answer for a Subject Library or Progress address, or null for any other address. */
export function subjectLibraryResponse(path: string, method = 'GET', body?: BodyInit | null): Response | null {
  if (path === '/api/v1/learner/progress/' && method === 'GET') return json(progress());
  if (path === '/api/v1/learner/promotion/' && method === 'GET') return json(promotion());
  if (path === '/api/v1/learner/portfolio/' && method === 'GET') return json({ entries: [] });
  if (path === '/api/v1/learner/co-curricular/' && method === 'GET') return json({ can_join: false, learners: [] });
  const progressOf = /^\/api\/v1\/learner\/progress\/subjects\/([a-z]+-\d+)\/$/.exec(path);
  if (progressOf && method === 'GET') {
    const found = SUBJECTS.find((x) => x.key === progressOf[1]);
    return found ? json(subjectProgress(found)) : json({ detail: "That subject isn't one of yours." }, 404);
  }
  if (path === '/api/v1/learner/subjects/') return json(library);
  const work = /^\/api\/v1\/learner\/subjects\/([a-z]+-\d+)\/(activities\/.*)$/.exec(path);
  if (work) return work[1] === mathsPage.subject.key ? sampleActivityResponse(work[2], method, body) : json({ detail: "That subject isn't one of yours." }, 404);
  if (path === '/api/v1/learner/practice-papers/') return json(practicePapers);
  const topic = /^\/api\/v1\/learner\/subjects\/([a-z]+-\d+)\/topics\/(\d+)\/$/.exec(path);
  if (topic) return topicResponse(topic[1], Number(topic[2]));
  const key = /^\/api\/v1\/learner\/subjects\/([a-z]+-\d+)\/$/.exec(path)?.[1];
  if (!key) return null;
  const found = SUBJECTS.find((s) => s.key === key);
  if (!found) return json({ detail: "That subject isn't one of yours." }, 404);
  if (found.subject === MATHS) return json({ ...mathsPage, activities: sampleActivities(), practicals: [], projects: [], exercises: [] });
  return json({ subject: found, topics: [], lessons: [], resources: [], activities: [], practicals: [], projects: [], exercises: [] });
}

/** One of the sample Mathematics class's topics, with its lessons and books and nothing reviewed. */
function topicResponse(key: string, id: number): Response {
  const found = mathsPage.topics.find((t) => t.id === id);
  if (key !== mathsPage.subject.key || !found) return json({ detail: "That subject isn't one of yours." }, 404);
  return json({
    subject: mathsPage.subject,
    topic: found,
    outcomes: [],
    verified: false,
    lessons: mathsPage.lessons.filter((l) => l.topic === id),
    resources: mathsPage.resources.filter((r) => r.topic === id).map((r) => ({ ...r, alignment: 'unverified', parts: [], outcomes: [] })),
    questions: [],
    exercises: [],
  });
}
