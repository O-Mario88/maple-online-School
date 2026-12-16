import { mock } from '@/mock';

import { readerFor } from './readerFor';
import { isSampleBook, sampleBook, sampleDocument, sampleShelf } from './sample-book';

const environment = readerFor(mock, 'our-environment');
if (!environment) throw new Error('the sample has Our Environment');

describe('a sample book as the library API gives it', () => {
  it('knows the sample shelf’s books and nothing else', () => {
    expect(isSampleBook(mock, 'our-environment')).toBe(true);
    expect(isSampleBook(mock, 'fractions')).toBe(true);
    expect(isSampleBook(mock, '172831d9-6381-4ae0-844e-7e59b04f3359')).toBe(false);
    expect(sampleBook(mock, 'not-a-book')).toBeNull();
  });

  it('is a published item with the sample’s title, subject, level, uploader and about, and its pages as a PDF', () => {
    const b = sampleBook(mock, 'our-environment');
    expect(b?.item).toMatchObject({
      id: 'our-environment',
      title: 'Our Environment',
      description: environment.book.about,
      content_type: 'textbook',
      publication_status: 'published',
      visibility_scope: 'global',
      external_url: '',
      uploader_name: 'Mrs. Harriet Akello',
      subject_name: 'Social Studies',
      class_level_name: 'P6',
    });
    expect(b?.item.file_url).toMatch(/^data:application\/pdf;base64,JVBERi0xLjc/);
  });

  it('opens where the sample learner left off: the chapter holding their page, and how much of the book they read', () => {
    const b = sampleBook(mock, 'our-environment');
    const read = Math.round((environment.saved.read.length / environment.book.pages) * 100);
    expect(b?.progress).toMatchObject({ last_position: 2, completion_percentage: `${read}.00`, status: 'in_progress', is_completed: false });
  });

  it('a video or audiobook has no pages to read and nothing to open', () => {
    const video = sampleBook(mock, 'solar-system');
    expect(video?.item.content_type).toBe('video');
    expect(video?.item.file_url).toBeNull();
    expect(sampleBook(mock, 'ple-top100')?.item.content_type).toBe('mock_exam');
  });

  it('stands beside the other sample books in its subject, without their files', () => {
    const shelf = sampleShelf(mock, 'fractions');
    expect(shelf.length).toBeGreaterThan(0);
    expect(shelf.every((i) => i.subject_name === 'Mathematics' && i.id !== 'fractions' && i.file_url === null)).toBe(true);
  });
});

describe('a sample book’s pages', () => {
  const doc = sampleDocument(environment);
  const texts = (i: number) => doc.sections[i].paragraphs.map((p) => p.text);

  it('opens on a title page, then a section for each chapter', () => {
    const chapters = environment.units.flatMap((u) => u.chapters);
    expect(doc.title).toBe('Our Environment');
    expect(doc.sections).toHaveLength(1 + chapters.length);
    expect(texts(0)).toEqual(['Our Environment', 'Social Studies · Primary 6', 'eBook · Mrs. Harriet Akello', environment.book.about]);
  });

  it('writes out the pages the sample has, and a chapter’s summary where it has none', () => {
    const written = environment.spreads[12].left.flatMap((b) => (b.kind === 'para' ? [b.text] : []));
    expect(written.length).toBeGreaterThan(0);
    expect(texts(1)).toEqual(expect.arrayContaining(written));
    expect(texts(1)).toContain('• The natural environment – things that occur in nature, such as forests, rivers, mountains, soil and the weather.');
    expect(texts(1)).toEqual(expect.arrayContaining(['• Water for drinking, cooking and cleaning.', '• Food from plants and animals.']));
    const second = environment.units[0].chapters[1];
    expect(texts(2)).toEqual([second.title, second.summary]);
  });

  it('carries the units and chapters as the book’s contents, without the numbers the reader gives them', () => {
    expect(doc.outline.map((u) => u.title)).toEqual(['Our Environment', 'Climate and Weather', 'Land and Water Resources', 'Environmental Challenges', 'Sustainable Living']);
    expect(doc.outline[0].section).toBe(1);
    expect(doc.outline[0].children?.map((c) => [c.title, c.section])).toEqual([
      ['Understanding Our Environment', 1],
      ['Natural Resources', 2],
      ['Environmental Conservation', 3],
      ['People and the Environment', 4],
    ]);
    expect(doc.outline[1].section).toBe(1 + environment.units[0].chapters.length);
  });
});
