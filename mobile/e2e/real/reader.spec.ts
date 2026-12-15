/**
 * The library reader, end to end on the real build, with a book Maple holds: a textbook of the design
 * learner's subject is added with a small PDF (two units, five chapters, fifteen pages of text). On a desk
 * the book scrolls as one column of pages; the contents open by unit and turn to a chapter; a search finds
 * the pages with a word; words selected on a page become a highlight Maple keeps; with the contents and the
 * tools put away the pages fill 85 to 95 percent of the screen's width, and full-width reading hides the
 * app's bars; opening the book again returns to the same page. On a phone the pages fill the screen under a
 * header with the page, and the bottom tools open the contents. The book, its file and anything the reader
 * saved for it are deleted afterwards.
 */
import { expect, type Page, test } from '@playwright/test';
import { join } from 'node:path';

import { bookPdf } from './book-pdf';
import { accessToken, API, DESKTOP, OUT, PHONE, settle, signIn } from './kit';
import { apiGet, sql } from './records';

interface Subject {
  subject: number | null;
  class: number | null;
  level: { id: number };
  key: string;
  topics: number;
}

const UNITS = [
  { title: 'Living Things', chapters: ['Plants', 'Animals'] },
  { title: 'Numbers', chapters: ['Fractions', 'Decimals', 'Percentages'] },
];
const PAGES = 15;

/** Adds a published textbook of the learner's subject, uploaded by the design teacher, with the PDF. */
async function arrange(): Promise<{ id: string; title: string }> {
  const learner = await accessToken('STUDENT');
  const teacher = await accessToken('TEACHER');
  const { subjects } = await apiGet<{ subjects: Subject[] }>(learner, '/api/v1/learner/subjects/');
  const subject = subjects.find((s) => s.class !== null && s.subject !== null && s.topics > 0);
  if (!subject || subject.subject === null) throw new Error('The design learner has no class with curriculum topics to test with.');
  const { topics } = await apiGet<{ topics: { id: number }[] }>(learner, `/api/v1/learner/subjects/${subject.key}/`);
  const me = await apiGet<{ id: number }>(teacher, '/api/v1/auth/me/');
  const title = `Reader check ${Date.now().toString(36)}`;
  const id = sql(`INSERT INTO resources_contentitem (id, title, description, content_type, owner_type, school_level, visibility_scope,
      publication_status, moderation_status, rejection_reason, external_url, mime_type, vimeo_video_id, vimeo_upload_status, language,
      version, is_featured, created_at, updated_at, published_at, class_level_id, subject_id, topic_id, uploaded_by_id)
    VALUES (gen_random_uuid(), '${title}', 'A book for the reader check.', 'textbook', 'teacher', '', 'global', 'published', 'approved',
      '', '', '', '', 'none', 'en', 1, false, now(), now(), now(),
      ${Math.trunc(subject.level.id)}, ${Math.trunc(subject.subject)}, ${Math.trunc(topics[0].id)}, ${Math.trunc(me.id)})
    RETURNING id`)
    .trim()
    .split('\n')[0];
  const res = await fetch(`${API}/api/v1/library/items/${id}/file/`, {
    method: 'PUT',
    headers: { authorization: `Bearer ${teacher}`, 'content-type': 'application/pdf' },
    body: Buffer.from(bookPdf(title, UNITS)),
  });
  if (!res.ok) throw new Error(`The book's file was refused (${res.status}).`);
  return { id, title };
}

/** Deletes the test book; its file, highlights, notes, bookmarks and licences go with it. */
function remove(book: string): void {
  if (!/^[0-9a-f-]{36}$/.test(book)) throw new Error(`Not a content item id: ${book}`);
  for (const table of ['resources_contentengagement', 'resources_contentauditlog', 'resources_contentassignment', 'resources_contentvisibilityrule']) {
    sql(`DELETE FROM ${table} WHERE content_item_id = '${book}'`);
  }
  sql(`DELETE FROM resources_contentitem WHERE id = '${book}'`);
}

const pageCount = (page: Page) => page.getByText(new RegExp(`^Page \\d+ of ${PAGES}$`)).first();
const pageNumber = async (page: Page) => Number(/Page (\d+)/.exec((await pageCount(page).textContent()) ?? '')?.[1] ?? 0);

/** Opens the book and waits for its pages. */
async function open(page: Page, id: string): Promise<void> {
  await page.goto(`/learn/library/${id}`);
  await settle(page);
  await expect(pageCount(page)).toBeVisible();
  await expect(page.locator('canvas').first()).toBeVisible();
}

/** Selects the start of a line of text on a page, as a learner would by dragging over it. */
async function selectWords(page: Page, pageNo: number): Promise<string> {
  return page.evaluate((n) => {
    const spans = [...document.querySelectorAll(`[data-page="${n}"] .maple-text span`)].filter((s) => (s.textContent ?? '').length > 20);
    const text = spans[2]?.firstChild;
    if (!text) throw new Error('No text on the page.');
    const range = document.createRange();
    range.setStart(text, 0);
    range.setEnd(text, (text.textContent ?? '').indexOf(' ', 12));
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
    return range.toString();
  }, pageNo);
}

test('A book Maple holds scrolls as one column, with contents, search, highlights, full-width reading and its place kept', async ({ browser }) => {
  test.setTimeout(4 * 60_000);
  const book = await arrange();
  const learner = await accessToken('STUDENT');
  try {
    const desk = await browser.newContext(DESKTOP);
    const page = await desk.newPage();
    const errors: string[] = [];
    // React #418 is the first draw of every page on this build, before the window size is known; crawl.spec.ts holds that count.
    page.on('pageerror', (e) => (/Minified React error #418/.test(e.message) ? undefined : errors.push(e.message)));
    await signIn(page, 'STUDENT');
    await open(page, book.id);

    // Continuous vertical scrolling is how it reads: scrolling the column moves to later pages.
    expect(await pageNumber(page)).toBe(1);
    await page.getByLabel('Book pages').hover();
    await page.mouse.wheel(0, 2600);
    await expect.poll(() => pageNumber(page)).toBeGreaterThan(1);
    await expect(page.locator('[data-page="3"] canvas')).toBeVisible();

    // The contents open by unit and turn to a chapter.
    await page.getByRole('button', { name: 'Open unit 2' }).click();
    await page.getByRole('button', { name: /^2\.2 Decimals, page 10$/ }).click();
    await expect(pageCount(page)).toHaveText(`Page 10 of ${PAGES}`);
    await page.screenshot({ path: join(OUT, 'reader-desk.png') });

    // Search lists the pages with the words, and one opens its page.
    const search = page.getByLabel('Search in this book').first();
    await search.fill('photosynthesis');
    const hit = page.getByRole('button', { name: /^Page 4, \d+ match/ }).first();
    await expect(hit).toBeVisible();
    await hit.click();
    await expect(pageCount(page)).toHaveText(`Page 4 of ${PAGES}`);
    await search.fill('');

    // Selected words become a highlight Maple keeps.
    await expect(page.locator('[data-page="4"] .maple-text span').first()).toBeAttached();
    const quote = await selectWords(page, 4);
    await page.getByRole('button', { name: 'Highlight in yellow' }).click();
    await expect
      .poll(async () => (await apiGet<{ results: { quote: string; page: number }[] }>(learner, `/api/v1/library/items/${book.id}/highlights/`)).results.map((h) => `${h.page}:${h.quote}`))
      .toContain(`4:${quote}`);

    // With the contents and the tools put away the pages fill most of the screen.
    await page.getByRole('button', { name: 'Hide contents' }).click();
    await page.getByRole('button', { name: 'Hide tools' }).click();
    const share = await page.locator('[data-page="4"]').evaluate((el) => el.getBoundingClientRect().width / window.innerWidth);
    expect(share).toBeGreaterThanOrEqual(0.85);
    expect(share).toBeLessThanOrEqual(0.95);
    await page.screenshot({ path: join(OUT, 'reader-desk-collapsed.png') });

    // Full-width reading hides the app's bars; Escape brings them back.
    await page.getByRole('button', { name: 'Full-width reading' }).click();
    await expect(page.getByRole('button', { name: 'Leave full-width reading' })).toBeVisible();
    await page.screenshot({ path: join(OUT, 'reader-desk-full-width.png') });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Full-width reading' })).toBeVisible();

    // Opening the book again returns to the page the learner was on.
    await page.getByRole('button', { name: 'Show contents' }).click();
    await page.getByRole('button', { name: 'Open unit 2' }).click();
    await page.getByRole('button', { name: /^2\.3 Percentages, page 13$/ }).click();
    await expect(pageCount(page)).toHaveText(`Page 13 of ${PAGES}`);
    await page.waitForTimeout(2_500);
    await open(page, book.id);
    await expect(pageCount(page)).toHaveText(`Page 13 of ${PAGES}`);
    expect(errors).toEqual([]);
    await desk.close();

    // On a phone the pages fill the screen under a header with the page; the bottom tools open the contents.
    const phone = await browser.newContext(PHONE);
    const small = await phone.newPage();
    await signIn(small, 'STUDENT');
    await open(small, book.id);
    await expect(pageCount(small)).toHaveText(`Page 13 of ${PAGES}`);
    const width = await small.locator('[data-page="13"]').evaluate((el) => el.getBoundingClientRect().width / window.innerWidth);
    expect(width).toBeGreaterThanOrEqual(0.85);
    await small.screenshot({ path: join(OUT, 'reader-phone.png') });
    // The contents open on the unit being read; another unit opens with its toggle.
    await small.getByRole('button', { name: 'Contents', exact: true }).click();
    await expect(small.getByRole('button', { name: /^2\.3 Percentages, page 13$/ })).toBeVisible();
    await small.getByRole('button', { name: 'Open unit 1' }).click();
    await small.getByRole('button', { name: /^1\.1 Plants, page 1$/ }).click();
    await expect(pageCount(small)).toHaveText(`Page 1 of ${PAGES}`);
    await phone.close();
  } finally {
    remove(book.id);
  }
});
