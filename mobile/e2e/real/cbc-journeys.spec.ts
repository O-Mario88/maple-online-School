/**
 * Phase 8c of docs/curriculum-cbc.md: the specification's §81 critical journeys for a learner, on the real build,
 * at a desk (1440), a tablet (820) and a phone (390). At each width the design learner goes from Home to the
 * Subject Library, opens a subject, plays a recorded lesson and comes back to the same tab, opens an exercise, an
 * Activity of Integration and a project in the subject's workspace, then their assignments, past papers, the
 * library and their learning progress, and is refused a teacher's page. Every page is checked for a crash, a
 * missing page or an error, for scrolling sideways, and scanned with axe-core (WCAG 2.x A and AA); the counts
 * per page and width are written to test-results/real/cbc-journeys.json for the register
 * (docs/curriculum-cbc-tests.md). The one exercise it needs is written by the design teacher through the API
 * and deleted afterwards with anything the learner saved for it.
 */
import { type BrowserContextOptions, expect, type Page, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { accessToken, API, DESKTOP, inspect, OUT, PHONE, settle, shown, signIn } from './kit';
import { apiGet, sql } from './records';

const TABLET: BrowserContextOptions = { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true };
const WIDTHS: readonly [string, BrowserContextOptions][] = [
  ['desktop 1440', DESKTOP],
  ['tablet 820', TABLET],
  ['phone 390', PHONE],
];
const AXE_PATH = require.resolve('axe-core/axe.min.js');
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

interface Item {
  id: number;
  title: string;
}
interface SubjectRow {
  key: string;
  name: string;
  subject: number | null;
  class: number | null;
  level: { id: number; name: string };
}
interface SubjectPage {
  topics: { id: number; name: string }[];
  lessons: Item[];
  activities: Item[];
  projects: Item[];
}
interface World {
  subject: SubjectRow;
  lesson: Item;
  activity: Item;
  project: Item;
  exercise: Item;
  /** The exercise as written, for the learner's own attempt to write it. */
  exerciseBody: string;
}

/** A one-question exercise on the topic's first outcome, published, for the class's school (the design teacher teaches at more than one). */
function exerciseBody(subject: SubjectRow, topic: number, outcome: number, title: string): string {
  const school = Number(sql(`SELECT institution_id FROM classes_class WHERE id = ${Math.trunc(subject.class ?? 0)}`).trim());
  return JSON.stringify({
    title,
    school_id: school,
    instructions: 'Answer the question, then check your work.',
    class_level_id: subject.level.id,
    subject_id: subject.subject,
    topic_id: topic,
    outcome_id: outcome,
    difficulty: 'standard',
    questions: [{ type: 'multiple_choice', prompt: 'Which one is a gas?', options: ['Oxygen', 'Iron'], answer: 0, explanation: 'Oxygen is a gas.' }],
    publish: true,
  });
}

/** Posts an exercise as the given account. */
const postExercise = async (token: string, body: string) =>
  fetch(`${API}/api/v1/activities/exercises/`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body });

/** Writes the exercise as the design teacher. */
async function writeExercise(body: string, title: string): Promise<Item> {
  const res = await postExercise(await accessToken('TEACHER'), body);
  const made = (await res.json()) as { id?: number };
  if (res.status !== 201 || !made.id) throw new Error(`The design teacher could not write the exercise (${res.status}).`);
  return { id: made.id, title };
}

/** A subject of the learner's with a recorded lesson, an Activity of Integration and a project, and an exercise on its first topic. */
async function arrange(): Promise<World> {
  const learner = await accessToken('STUDENT');
  const { subjects } = await apiGet<{ subjects: SubjectRow[] }>(learner, '/api/v1/learner/subjects/');
  for (const subject of subjects.filter((s) => s.class !== null && s.subject !== null)) {
    const page = await apiGet<SubjectPage>(learner, `/api/v1/learner/subjects/${subject.key}/`);
    if (!page.lessons.length || !page.activities.length || !page.projects.length || !page.topics.length) continue;
    const topic = page.topics[0].id;
    const { outcomes } = await apiGet<{ outcomes: { id: number }[] }>(learner, `/api/v1/learner/subjects/${subject.key}/topics/${topic}/`);
    if (!outcomes.length) continue;
    const title = `Journey check ${Date.now().toString(36)}`;
    const body = exerciseBody(subject, topic, outcomes[0].id, title);
    const exercise = await writeExercise(body, title);
    return { subject, lesson: page.lessons[0], activity: page.activities[0], project: page.projects[0], exercise, exerciseBody: body };
  }
  throw new Error('No subject of the design learner has a lesson, an activity, a project and a topic with outcomes.');
}

function removeExercise(id: number): void {
  const n = Math.trunc(id);
  sql(`DELETE FROM exercise_attempts WHERE exercise_id = ${n}`);
  sql(`DELETE FROM exercise_questions WHERE exercise_id = ${n}`);
  sql(`DELETE FROM exercises WHERE id = ${n}`);
}

interface Visit {
  width: string;
  step: string;
  url: string;
  overflow: number;
  shown: string[];
  critical: number;
  serious: number;
  rules: Record<string, number>;
}

async function axe(page: Page): Promise<Pick<Visit, 'critical' | 'serious' | 'rules'>> {
  await page.addScriptTag({ path: AXE_PATH });
  const violations = await page.evaluate(async (tags) => {
    const run = (window as unknown as { axe: { run: (c: Document, o: object) => Promise<{ violations: { id: string; impact: string | null; nodes: unknown[] }[] }> } }).axe;
    const result = await run.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'] });
    return result.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length }));
  }, AXE_TAGS);
  const out = { critical: 0, serious: 0, rules: {} as Record<string, number> };
  for (const v of violations) {
    if (v.impact !== 'critical' && v.impact !== 'serious') continue;
    out[v.impact] += v.nodes;
    out.rules[`${v.impact}:${v.id}`] = v.nodes;
  }
  return out;
}

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const visible = (page: Page, text: string) => expect(page.getByText(text).filter({ visible: true }).first()).toBeVisible();
const lessonLink = (page: Page, title: string) => page.getByRole('link', { name: new RegExp(`^${escape(title)} Recorded lesson`) }).first();

/** The learner menu's Subjects: a top-bar item on a desk, a bottom tab or link on a phone or tablet. */
const subjectsInMenu = (page: Page) =>
  page.getByRole('menuitem', { name: 'Subjects', exact: true }).or(page.getByRole('link', { name: 'Subjects', exact: true })).or(page.getByRole('tab', { name: 'Subjects', exact: true })).first();

const PAGES = [
  ['Assignments', '/learn/assignments'],
  ['Past papers', '/learn/past-papers'],
  ['Library', '/learn/library'],
  ['Learning progress', '/learn/progress'],
] as const;

/** One width's journey; each page it reaches is checked and recorded in visits. */
async function journey(page: Page, width: string, w: World, visits: Visit[]): Promise<void> {
  const subjectPage = `/learn/subjects/${w.subject.key}`;
  const record = async (step: string) => {
    await settle(page);
    const state = shown(await inspect(page));
    const url = new URL(page.url());
    const visit: Visit = { width, step, url: url.pathname + url.search, overflow: await overflow(page), shown: state, ...(await axe(page)) };
    visits.push(visit);
    expect(state, `${width}, ${step}`).toEqual([]);
    expect(visit.overflow, `${width}, ${step} scrolls sideways`).toBeLessThanOrEqual(0);
  };

  await test.step(`${width}: Subjects in the menu opens the Subject Library (curriculum navigation)`, async () => {
    await signIn(page, 'STUDENT');
    await page.goto('/');
    await settle(page);
    await subjectsInMenu(page).click();
    await expect(page).toHaveURL(/\/learn\/subjects(\?|$)/);
    await expect(page.getByRole('heading', { name: 'Subject Library' })).toBeVisible();
    await record('Subject Library');
  });
  await test.step(`${width}: a subject opens with its tabs (subject selection, resource discovery)`, async () => {
    await page.goto(subjectPage);
    // The subject's own page is its workspace, with the subject's tabs.
    await expect(page.getByRole('tab', { name: 'Topics & Terms', exact: true }).first()).toBeVisible();
    await record('Subject page');
  });
  await test.step(`${width}: a recorded lesson opens in the lesson player, and Back returns to Video Lessons (NAV-12)`, async () => {
    await page.goto(`${subjectPage}?tab=videos`);
    await lessonLink(page, w.lesson.title).click();
    await expect(page).toHaveURL(new RegExp(`/learn/lesson\\?id=${w.lesson.id}`));
    await record('Lesson player');
    await page.goBack();
    await expect(page).toHaveURL(/tab=videos/);
    await expect(lessonLink(page, w.lesson.title)).toBeVisible();
  });
  await test.step(`${width}: an exercise opens in the practice workspace`, async () => {
    await page.goto(`${subjectPage}?tab=exercises&exercise=${w.exercise.id}`);
    await visible(page, w.exercise.title);
    await visible(page, 'Which one is a gas?');
    await record('Exercise');
  });
  await test.step(`${width}: an Activity of Integration opens in its workspace`, async () => {
    await page.goto(`${subjectPage}?tab=activities&activity=${w.activity.id}`);
    await visible(page, w.activity.title);
    await record('Activity of Integration');
  });
  await test.step(`${width}: a project opens in its workspace`, async () => {
    await page.goto(`${subjectPage}?tab=projects&project=${w.project.id}`);
    await visible(page, w.project.title);
    await record('Project');
  });
  for (const [step, path] of PAGES) {
    await test.step(`${width}: ${step} opens`, async () => {
      await page.goto(path);
      await expect(page).toHaveURL(new RegExp(`${path}(\\?|$)`));
      await record(step);
    });
  }
  await test.step(`${width}: a teacher's page is not the learner's (authorization)`, async () => {
    await page.goto('/teach/assignments');
    await settle(page);
    const state = await inspect(page);
    expect(state.roleNotice || !new URL(page.url()).pathname.startsWith('/teach'), `${width}: a learner reached a teacher's page`).toBe(true);
  });
}

test('A learner’s §81 journeys work at a desk, a tablet and a phone', async ({ browser }) => {
  test.setTimeout(15 * 60_000);
  const w = await arrange();
  const visits: Visit[] = [];
  try {
    for (const [width, options] of WIDTHS) {
      const context = await browser.newContext(options);
      await journey(await context.newPage(), width, w, visits);
      await context.close();
    }
    await test.step('the API refuses what is not the learner’s (authorization)', async () => {
      const learner = await accessToken('STUDENT');
      const notTheirs = await fetch(`${API}/api/v1/learner/subjects/class-999999999/`, { headers: { authorization: `Bearer ${learner}` } });
      expect(notTheirs.status).toBe(404);
      // A learner teaches at no school: writing an exercise is forbidden, and naming the class's school is refused too.
      const { school_id: _school, ...anySchool } = JSON.parse(w.exerciseBody) as Record<string, unknown>;
      expect((await postExercise(learner, JSON.stringify(anySchool))).status).toBe(403);
      expect((await postExercise(learner, w.exerciseBody)).status).toBe(400);
      expect(sql(`SELECT count(*) FROM exercises WHERE title = '${w.exercise.title}'`).trim()).toBe('1');
    });
  } finally {
    removeExercise(w.exercise.id);
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, 'cbc-journeys.json'), `${JSON.stringify(visits, null, 2)}\n`);
  }
});
