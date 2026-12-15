/**
 * The learner's Subject Library, end to end on the real build. Subjects in the menu opens the library
 * (never a single subject) on a desk and on a phone; the learner picks their class and a subject beside the
 * list; the subject's book, from the main library, opens in the reader from the Books tab and from its topic
 * in the Topic Explorer, and Back returns to the same place; a recorded lesson opens in the lesson player and
 * the Video Lessons page opens on the subject; a past paper of the class's exam opens in the exam simulator
 * and All past papers on the past papers page; and on a phone a subject opens on its own page. It runs as
 * the design learner, on the classes they are in. The one textbook it adds, for a subject and topic of theirs,
 * is deleted afterwards with anything the reader saved for it.
 */
import { expect, type Page, test } from '@playwright/test';

import { levelLabel } from '../../src/features/learner/subjects/subject-library';
import { accessToken, API, DESKTOP, PHONE, settle, signIn } from './kit';
import { apiGet, sql } from './records';

interface Level {
  id: number;
  name: string;
  board: string;
}
interface Subject {
  key: string;
  name: string;
  slug: string;
  subject: number | null;
  class: number | null;
  level: Level;
  topics: number;
  lessons: number;
}
interface Library {
  context: { curriculum: string; levels: Level[] };
  subjects: Subject[];
}
interface SubjectPage {
  topics: { id: number; name: string }[];
  lessons: { id: number; title: string }[];
}
interface Paper {
  id: number;
  board: string;
  subject: string;
  title: string;
}

interface World {
  levels: Level[];
  /** The learner's curriculum, as the book's line names it ("NCDC Curriculum"). */
  curriculum: string;
  subject: Subject;
  topic: { id: number; name: string };
  lesson: { id: number; title: string } | undefined;
  book: { id: string; title: string };
  /** A subject of the learner's with a past paper of its class's exam, and that paper, when the papers have one. */
  papers: { subject: Subject; paper: Paper } | null;
}

/** A subject of the learner's with a class and topics, a published textbook added on its first topic, and a subject with a past paper. */
async function arrange(): Promise<World> {
  const token = await accessToken('STUDENT');
  const library = await apiGet<Library>(token, '/api/v1/learner/subjects/');
  const subject = library.subjects.find((s) => s.class !== null && s.subject !== null && s.topics > 0);
  if (!subject || subject.subject === null) throw new Error('The design learner has no class with curriculum topics to test with.');
  const page = await apiGet<SubjectPage>(token, `/api/v1/learner/subjects/${subject.key}/`);
  const { papers } = await apiGet<{ papers: Paper[] }>(token, '/api/v1/learner/practice-papers/');
  const paperOf = (s: Subject) => papers.find((p) => s.slug !== '' && p.board === s.level.board && p.subject === s.slug);
  const withPaper = library.subjects.find((s) => paperOf(s));
  const topic = page.topics[0];
  const title = `Subject Library check ${Date.now().toString(36)}`;
  const uploader = Number(sql(`SELECT id FROM accounts_user WHERE role = 'teacher' ORDER BY id LIMIT 1`).trim());
  const id = sql(`INSERT INTO resources_contentitem (id, title, description, content_type, owner_type, school_level, visibility_scope,
      publication_status, moderation_status, rejection_reason, external_url, mime_type, vimeo_video_id, vimeo_upload_status, language,
      version, is_featured, created_at, updated_at, published_at, class_level_id, subject_id, topic_id, uploaded_by_id)
    VALUES (gen_random_uuid(), '${title}', 'A book for the Subject Library check.', 'textbook', 'teacher', '', 'global', 'published', 'approved',
      '', 'https://example.com/subject-library-check', '', '', 'none', 'en', 1, false, now(), now(), now(),
      ${Math.trunc(subject.level.id)}, ${Math.trunc(subject.subject)}, ${Math.trunc(topic.id)}, ${uploader})
    RETURNING id`)
    .trim()
    .split('\n')[0];
  const paper = withPaper ? paperOf(withPaper) : undefined;
  return {
    levels: library.context.levels,
    curriculum: library.context.curriculum,
    subject,
    topic,
    lesson: page.lessons[0],
    book: { id, title },
    papers: withPaper && paper ? { subject: withPaper, paper } : null,
  };
}

/** Deletes the test book and what opening it saved. */
function remove(book: string): void {
  if (!/^[0-9a-f-]{36}$/.test(book)) throw new Error(`Not a content item id: ${book}`);
  for (const table of ['resources_contentengagement', 'resources_contentauditlog', 'resources_contentassignment', 'resources_contentvisibilityrule']) {
    sql(`DELETE FROM ${table} WHERE content_item_id = '${book}'`);
  }
  sql(`DELETE FROM resources_contentitem WHERE id = '${book}'`);
}

/** The learner menu's Subjects: a top-bar item on a desk, a bottom tab on a phone. */
const subjectsInMenu = (page: Page) =>
  page.getByRole('menuitem', { name: 'Subjects', exact: true }).or(page.getByRole('link', { name: 'Subjects', exact: true })).or(page.getByRole('tab', { name: 'Subjects', exact: true })).first();

async function openLibraryFromMenu(page: Page): Promise<void> {
  await signIn(page, 'STUDENT');
  await page.goto('/');
  await settle(page);
  await subjectsInMenu(page).click();
  await expect(page).toHaveURL(/\/learn\/subjects$/);
  await expect(page.getByRole('heading', { name: 'Subject Library' })).toBeVisible();
}

/** Picks a class level in My Class, when the learner has more than one and it isn't the one shown. */
async function chooseLevel(page: Page, w: World, level: Level): Promise<void> {
  if (w.levels.length < 2) return;
  await page.getByRole('button', { name: /^My Class / }).click();
  await page.getByRole('button', { name: levelLabel(level.name), exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`level=${level.id}`));
}

const TABS = ['Books', 'Past Papers', 'Video Lessons', 'Notes', 'Worksheets', 'Topic Explorer'];
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// A control is read by the words it shows (WCAG 2.5.3): a subject by its name and count of resources.
const subjectName = (name: string) => new RegExp(`^${escape(name)} \\d+ resources?$`);

test('Subjects opens the library; a subject’s books, topics, lessons and past papers open on their own pages, and Back keeps the place', async ({ browser }) => {
  test.setTimeout(4 * 60_000);
  const w = await arrange();
  const label = subjectName(w.subject.name);
  try {
    const page = await (await browser.newContext(DESKTOP)).newPage();
    await test.step('Subjects in the menu opens the Subject Library on the learner’s own class', async () => {
      await openLibraryFromMenu(page);
      await expect(page.getByLabel(/^Past Papers: \d+$/).first()).toBeVisible();
    });

    await test.step('the learner picks their class and a subject, which opens beside the list with its six tabs', async () => {
      await chooseLevel(page, w, w.subject.level);
      await page.getByRole('button', { name: label }).click();
      await expect(page).toHaveURL(new RegExp(`subject=${w.subject.key}`));
      for (const name of TABS) await expect(page.getByRole('tab', { name, exact: true })).toBeVisible();
    });

    await test.step('the book from the main library opens in the reader from the Books tab, and Back returns to the subject', async () => {
      await page.getByRole('tab', { name: 'Books', exact: true }).click();
      const book = page.getByRole('link', { name: [`${w.book.title}, Digital Book`, w.curriculum && `${w.curriculum} Curriculum`, w.topic.name].filter(Boolean).join(' · ') });
      await book.click();
      await expect(page).toHaveURL(new RegExp(`/learn/library/${w.book.id}`));
      await settle(page);
      await expect(page.getByText('Reading Progress').filter({ visible: true }).first()).toBeVisible();
      await expect(page.getByText(w.book.title).filter({ visible: true }).first()).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(new RegExp(`subject=${w.subject.key}`));
      await expect(book).toBeVisible();
    });

    await test.step('the Topic Explorer lists the topic with its book', async () => {
      await page.getByRole('tab', { name: 'Topic Explorer', exact: true }).click();
      await page.getByRole('link', { name: new RegExp(`^1 ${escape(w.topic.name)} `) }).click();
      await expect(page).toHaveURL(new RegExp(`topic=${w.topic.id}`));
      await expect(page).toHaveURL(/tab=topics/);
      await expect(page.getByRole('link', { name: new RegExp(`^${escape(w.book.title)} Textbook`) })).toBeVisible();
    });

    if (w.lesson) {
      const lesson = w.lesson;
      await test.step('a recorded lesson opens in the lesson player, and the Video Lessons page opens on the subject', async () => {
        await page.getByRole('tab', { name: 'Video Lessons', exact: true }).click();
        await page.getByRole('link', { name: new RegExp(`^${escape(lesson.title)} Recorded lesson`) }).first().click();
        await expect(page).toHaveURL(new RegExp(`/learn/lesson\\?id=${lesson.id}`));
        await page.goBack();
        await expect(page).toHaveURL(/tab=videos/);
        await page.getByRole('button', { name: 'Open Video Lessons' }).click();
        await expect(page).toHaveURL(/\/learn\/lessons\?subject=/);
        await page.goBack();
        await expect(page).toHaveURL(/tab=videos/);
      });
    }

    const papers = w.papers;
    if (papers) {
      await test.step('a past paper of the class’s exam opens in the exam simulator, and All past papers on the past papers page', async () => {
        await chooseLevel(page, w, papers.subject.level);
        await page.getByRole('button', { name: subjectName(papers.subject.name) }).click();
        await page.getByRole('tab', { name: 'Past Papers', exact: true }).click();
        await page.getByRole('link', { name: new RegExp(`^${escape(papers.paper.title)} `) }).click();
        await expect(page).toHaveURL(new RegExp(`/learn/paper\\?id=${papers.paper.id}`));
        await page.goBack();
        await expect(page).toHaveURL(/tab=papers/);
        await page.getByRole('button', { name: 'All past papers' }).click();
        await expect(page).toHaveURL(/\/learn\/past-papers/);
      });
    } else {
      test.info().annotations.push({ type: 'not covered', description: 'No practice paper matches an exam board and subject of the design learner’s classes.' });
    }

    await test.step('on a phone, the Subjects tab opens the library and a subject opens on its own page, with nothing off the screen', async () => {
      const phone = await (await browser.newContext(PHONE)).newPage();
      await openLibraryFromMenu(phone);
      expect(await overflow(phone)).toBeLessThanOrEqual(0);
      await chooseLevel(phone, w, w.subject.level);
      await phone.getByRole('link', { name: label }).click();
      await expect(phone).toHaveURL(new RegExp(`/learn/subjects/${w.subject.key}`));
      // The subject's own page is its workspace, with the subject's tabs.
      await expect(phone.getByRole('tab', { name: 'Topics & Terms', exact: true })).toBeVisible();
      expect(await overflow(phone)).toBeLessThanOrEqual(0);
      await phone.getByRole('link', { name: 'Back to Subjects' }).click();
      await expect(phone).toHaveURL(/\/learn\/subjects(\?|$)/);
    });

    await test.step('a subject that isn’t the learner’s is not found', async () => {
      const res = await fetch(`${API}/api/v1/learner/subjects/class-999999999/`, { headers: { authorization: `Bearer ${await accessToken('STUDENT')}` } });
      expect(res.status).toBe(404);
    });
  } finally {
    remove(w.book.id);
  }
});
