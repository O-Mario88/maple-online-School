import type { ApiChoices } from './form-live';
import { emptyDraft } from './form-page';
import { approachFor, missingLines, readingOf, sourceKind, sourceProblems, spanOf, tiedToOutcome, videoOf, withReport } from './source-page';

const LINE = { evidence: 'Pages', descriptors: { further_practice: 'a', developing: 'b', demonstrating: 'c' }, max_marks: 5 };
const TEXTBOOK: ApiChoices['reading_approaches'][number] = {
  key: 'textbook',
  label: 'A textbook chapter',
  tasks: ['Explain the main idea.', 'Which example shows it best? Name the page.'],
  criteria: [
    { ...LINE, name: 'Understanding', aspect: 'understanding' },
    { ...LINE, name: 'Evidence from the text', aspect: 'evidence' },
  ],
};
const report = { ...emptyDraft(), type: 'book_report', situation: 'Find out how a trader knows a day paid.', source: { item: 'b1', chapter: '6. Business Arithmetic', span: '112 to 124' } };
const film = { ...emptyDraft(), type: 'video', source: { item: 'v1', chapter: '', span: '4 to 12' } };

describe('the book or video an activity is on', () => {
  it('reads pages the ways teachers write them', () => {
    expect(['112 to 124', '112-124', ' 112 – 124 ', 'pages 112 to 124'].map(spanOf)).toEqual(Array(4).fill({ from: 112, to: 124 }));
    expect(spanOf('112')).toEqual({ from: 112, to: 112 });
    expect(spanOf('')).toBeNull();
    expect(['124 to 112', 'all of it', '1 to 2 to 3'].map(spanOf)).toEqual(['wrong', 'wrong', 'wrong']);
  });

  it('asks for a book, and the chapter or the pages of it', () => {
    expect(sourceProblems(report)).toEqual([]);
    expect(sourceProblems({ ...report, source: { item: '', chapter: '', span: '' } })).toEqual(['Choose the book learners read.', 'Give the chapter or the pages to read.']);
    expect(sourceProblems({ ...report, source: { ...report.source, span: '' } })).toEqual([]);
    expect(sourceProblems({ ...report, source: { ...report.source, span: '0 to 4' } })).toEqual(['Write the pages from the first to the last, such as 112 to 124.']);
  });

  it('asks for a video, all of it unless minutes are given', () => {
    expect(sourceProblems(film)).toEqual([]);
    expect(sourceProblems({ ...film, source: { item: 'v1', chapter: '', span: '' } })).toEqual([]);
    expect(sourceProblems({ ...film, source: { item: '', chapter: '', span: '12' } })).toEqual(['Choose the video learners watch.', 'Write the minutes from the first to the last, such as 4 to 12.']);
  });

  it('asks nothing of any other type', () => {
    expect(sourceKind('research')).toBeNull();
    expect(sourceProblems({ ...report, type: 'research', source: { item: '', chapter: '', span: '' } })).toEqual([]);
  });

  it('sends only a whole source, as the type it belongs to', () => {
    expect(readingOf(report, 'textbook')).toEqual({ item_id: 'b1', chapter: '6. Business Arithmetic', from_page: 112, to_page: 124, purpose: report.situation, approach: 'textbook' });
    expect(readingOf({ ...report, situation: ' ', title: 'What the chapter says' }, 'textbook')?.purpose).toBe('What the chapter says');
    expect(readingOf({ ...report, source: { ...report.source, item: '' } }, 'textbook')).toBeUndefined();
    expect(readingOf(film, 'textbook')).toBeUndefined();
    expect(videoOf(film)).toEqual({ item_id: 'v1', from_minute: 4, to_minute: 12 });
    expect(videoOf({ ...film, source: { ...film.source, span: '' } })).toEqual({ item_id: 'v1', from_minute: null, to_minute: null });
    expect(videoOf(report)).toBeUndefined();
  });

  it('reads a textbook as a chapter and anything else to learn from', () => {
    expect(approachFor('textbook')).toBe('textbook');
    expect(approachFor('notes')).toBe('information');
  });

  it('writes Maple’s own parts and criteria into a report with nothing written, tied to its one outcome', () => {
    const filled = withReport({ ...report, outcomes: ['31'] }, TEXTBOOK);
    expect(filled.tasks.map((t) => t.text)).toEqual(TEXTBOOK.tasks);
    expect(filled.criteria.map((c) => [c.name, c.marks, c.outcome, c.aspect])).toEqual([
      ['Understanding', '5', '31', 'understanding'],
      ['Evidence from the text', '5', '', 'evidence'],
    ]);
    expect(filled.evidence).toEqual(['written_report']);
  });

  it('ties a report’s understanding to its one outcome when that is chosen after the book', () => {
    const filled = withReport(report, TEXTBOOK);
    expect(tiedToOutcome({ ...filled, outcomes: ['31'] }).criteria.map((c) => c.outcome)).toEqual(['31', '']);
    expect(tiedToOutcome({ ...filled, outcomes: ['31', '32'] }).criteria.map((c) => c.outcome)).toEqual(['', '']);
    const said = { ...filled, outcomes: ['31'], criteria: filled.criteria.map((c) => (c.aspect === 'evidence' ? { ...c, outcome: '31' } : c)) };
    expect(tiedToOutcome(said)).toBe(said);
  });

  it('leaves what the teacher wrote as it is', () => {
    const own = { ...report, tasks: [{ id: 't1', text: 'My own question', outcome: '', resource: '', prompt: '' }] };
    expect(withReport(own, TEXTBOOK).tasks).toBe(own.tasks);
  });

  it('names the criteria a report still needs, by the names that give them their meaning', () => {
    const filled = withReport(report, TEXTBOOK);
    expect(missingLines(filled, TEXTBOOK)).toEqual([]);
    const renamed = { ...filled, criteria: filled.criteria.filter((c) => c.aspect !== 'evidence') };
    expect(missingLines(renamed, TEXTBOOK)).toEqual(['Add a criterion called “Evidence from the text”. A book report is marked on it by itself.']);
    const byName = { ...renamed, criteria: [...renamed.criteria, { ...filled.criteria[1], id: 'c9', aspect: '' as const, name: 'evidence from the text ' }] };
    expect(missingLines(byName, TEXTBOOK)).toEqual([]);
  });
});
