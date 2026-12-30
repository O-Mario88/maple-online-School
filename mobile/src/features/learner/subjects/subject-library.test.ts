import {
  chipCounts,
  classStats,
  continueFor,
  defaultShelf,
  lessonShare,
  levelLabel,
  onTopic,
  papersFor,
  parseShelf,
  parseTopic,
  pickLevel,
  pickSubject,
  resourceHref,
  shelfOf,
  SHELVES,
  shelvesFor,
  strandGroups,
  type LibrarySubject,
  type PracticePaper,
  type SubjectPage,
  subjectTotal,
  topicStatus,
} from './subject-library';

const P6 = { id: 6, name: 'P6', board: 'uneb-ple' };
const S2 = { id: 9, name: 'S2', board: 'uneb-uce' };

const subject = (over: Partial<LibrarySubject> = {}): LibrarySubject => ({
  key: 'class-1',
  name: 'Mathematics',
  slug: 'mathematics',
  subject: 5,
  class: 1,
  level: P6,
  topics: 0,
  resources: 0,
  kinds: {},
  lessons: 0,
  done: 0,
  activities: 0,
  exercises: 0,
  latest_topic: '',
  ...over,
});

const paper = (id: number, board: string, slug: string): PracticePaper => ({
  id,
  board,
  subject: slug,
  year: 2023,
  paper: 'Paper 1',
  exam: 'PLE',
  subject_name: slug,
  title: `PLE ${slug} 2023`,
  section: '',
  minutes: 60,
  questions: 20,
  marks: 20,
  saved: false,
  label: 'unclassified',
  source: '',
  permitted_use: 'unrecorded',
});

const resource = (id: string, content_type: string, topic: number | null = null): SubjectPage['resources'][number] => ({
  id,
  title: id,
  description: '',
  content_type,
  topic,
  topic_name: '',
  duration_seconds: null,
  cover: null,
  published_at: null,
});

const lesson = (id: number, topic: number | null, done: boolean) => ({ id, title: `Lesson ${id}`, topic, seconds: 600, done });

const page = (over: Partial<SubjectPage> = {}): SubjectPage => ({ subject: subject(), topics: [], lessons: [], resources: [], activities: [], practicals: [], projects: [], exercises: [], ...over });

describe('resourceHref, the one rule for where anything opens', () => {
  it('opens a catalogue item in the reader', () => {
    expect(resourceHref({ kind: 'item', id: 'abc' })).toEqual({ pathname: '/learn/library/[id]', params: { id: 'abc' } });
  });
  it('opens a recorded lesson in the lesson player', () => {
    expect(resourceHref({ kind: 'lesson', id: 42 })).toEqual({ pathname: '/learn/lesson', params: { id: '42' } });
  });
  it('opens a past paper in the exam simulator, and all of them on the past papers page', () => {
    expect(resourceHref({ kind: 'paper', id: 7 })).toEqual({ pathname: '/learn/paper', params: { id: '7' } });
    expect(resourceHref({ kind: 'papers' })).toEqual({ pathname: '/learn/past-papers' });
  });
  it('opens the Video Lessons page on a subject', () => {
    expect(resourceHref({ kind: 'videos', subject: 'Mathematics' })).toEqual({ pathname: '/learn/lessons', params: { subject: 'Mathematics' } });
  });
  it('opens a subject on its page', () => {
    expect(resourceHref({ kind: 'subject', key: 'class-3' })).toEqual({ pathname: '/learn/subjects/[key]', params: { key: 'class-3' } });
  });
});

describe('shelves', () => {
  it('lists the six tabs in the order of the design, then Exercises, Activities of Integration, Practicals and Project Work', () => {
    expect(SHELVES.map((s) => s.label)).toEqual(['Books', 'Past Papers', 'Video Lessons', 'Notes', 'Worksheets', 'Topic Explorer', 'Exercises', 'Activities of Integration', 'Practicals', 'Project Work']);
  });
  it('shows Exercises only when the subject has some, beside the Topic Explorer', () => {
    expect(shelvesFor({ activities: 1 }).map((s) => s.key)).not.toContain('exercises');
    expect(shelvesFor({ exercises: 3, activities: 1 }).slice(5, 8).map((s) => s.key)).toEqual(['topics', 'exercises', 'activities']);
    expect(parseShelf('exercises', {})).toBeNull();
    expect(parseShelf('exercises', { exercises: 1 })).toBe('exercises');
  });
  it('shows Project Work only when the subject has projects', () => {
    expect(shelvesFor({}).map((s) => s.key)).not.toContain('projects');
    expect(shelvesFor({ projects: 1 }).map((s) => s.key)).toEqual(['books', 'papers', 'videos', 'notes', 'worksheets', 'topics', 'projects']);
    expect(parseShelf('projects', { activities: 3 })).toBeNull();
    expect(parseShelf('projects', { projects: 2 })).toBe('projects');
  });
  it('shows Activities of Integration only when the subject has some, and keeps its tab out of the address otherwise', () => {
    expect(shelvesFor().map((s) => s.key)).toEqual(['books', 'papers', 'videos', 'notes', 'worksheets', 'topics']);
    expect(shelvesFor({ activities: 2 }).map((s) => s.key)).toContain('activities');
    expect(parseShelf('activities', {})).toBeNull();
    expect(parseShelf('activities', { activities: 1 })).toBe('activities');
  });
  it('shows Practicals only when the subject has some, between its activities and its projects', () => {
    expect(shelvesFor({ activities: 1, projects: 1 }).map((s) => s.key)).not.toContain('practicals');
    expect(shelvesFor({ activities: 1, practicals: 2, projects: 1 }).slice(-3).map((s) => s.label)).toEqual(['Activities of Integration', 'Practicals', 'Project Work']);
    expect(parseShelf('practicals', { activities: 4 })).toBeNull();
    expect(parseShelf('practicals', { practicals: 1 })).toBe('practicals');
  });
  it('puts each content type on its shelf, anything else with the books', () => {
    expect(['textbook', 'pdf', 'slides', 'video', 'notes', 'worksheet', 'assignment', 'project'].map(shelfOf)).toEqual(['books', 'books', 'books', 'videos', 'notes', 'worksheets', 'worksheets', 'books']);
  });
  it('keeps a known tab from the address, and nothing else', () => {
    expect(parseShelf('papers')).toBe('papers');
    expect(parseShelf('rm -rf')).toBeNull();
    expect(parseShelf(['books'])).toBeNull();
  });
  it('opens on the first shelf that has something, else Books', () => {
    expect(defaultShelf(chipCounts(subject({ kinds: { notes: 2 } }), 0))).toBe('notes');
    expect(defaultShelf(chipCounts(subject({ lessons: 1 }), 0))).toBe('videos');
    expect(defaultShelf(chipCounts(subject(), 3))).toBe('papers');
    expect(defaultShelf(chipCounts(subject(), 0))).toBe('books');
  });
});

describe('past papers', () => {
  const papers = [paper(1, 'uneb-ple', 'mathematics'), paper(2, 'uneb-uce', 'mathematics'), paper(3, 'uneb-ple', 'english')];
  it("are the papers of the subject's exam", () => {
    expect(papersFor(subject(), papers).map((p) => p.id)).toEqual([1]);
    expect(papersFor(subject({ level: S2 }), papers).map((p) => p.id)).toEqual([2]);
  });
  it('are none without an exam board or a curriculum subject', () => {
    expect(papersFor(subject({ level: { ...P6, board: '' } }), papers)).toEqual([]);
    expect(papersFor(subject({ slug: '' }), papers)).toEqual([]);
  });
});

describe('counts', () => {
  const maths = subject({ resources: 6, kinds: { textbook: 2, pdf: 1, video: 1, notes: 1, worksheet: 1 }, lessons: 3, done: 1 });
  it('gives the chips: digital books, videos (catalogue and recorded), papers, notes, worksheets and the rest', () => {
    expect(chipCounts(maths, 2)).toEqual({ books: 2, videos: 4, papers: 2, notes: 1, worksheets: 1, other: 1 });
  });
  it("adds a subject's catalogue items, recorded lessons and past papers", () => {
    expect(subjectTotal(maths, 2)).toBe(11);
  });
  it("sums a class's subjects for the stats strip", () => {
    const english = subject({ key: 'class-2', name: 'English', slug: 'english', resources: 1, kinds: { textbook: 1 } });
    const papers = [paper(1, 'uneb-ple', 'mathematics'), paper(2, 'uneb-ple', 'mathematics'), paper(3, 'uneb-uce', 'english')];
    expect(classStats([maths, english], papers)).toEqual({ subjects: 2, resources: 12, videos: 4, papers: 2, books: 3 });
  });
});

describe('the address', () => {
  const subjects = [subject(), subject({ key: 'class-2', level: S2 }), subject({ key: 'subject-4', class: null })];
  it('keeps a class level of the learner, else their first', () => {
    expect(pickLevel('9', [P6, S2])).toEqual(S2);
    expect(pickLevel('77', [P6, S2])).toEqual(P6);
    expect(pickLevel(undefined, [])).toBeNull();
  });
  it('keeps a subject at the level, else its first', () => {
    expect(pickSubject('subject-4', subjects, P6)?.key).toBe('subject-4');
    expect(pickSubject('class-2', subjects, P6)?.key).toBe('class-1');
    expect(pickSubject(undefined, subjects, S2)?.key).toBe('class-2');
  });
  it('keeps only a topic of the subject', () => {
    expect(parseTopic('7', [{ id: 7, name: 'Fractions', strand: '', school_choice: '', term: null }])).toBe(7);
    expect(parseTopic('8', [{ id: 7, name: 'Fractions', strand: '', school_choice: '', term: null }])).toBeNull();
    expect(parseTopic('7abc', [{ id: 7, name: 'Fractions', strand: '', school_choice: '', term: null }])).toBeNull();
  });
});

describe('topics', () => {
  const p = page({
    topics: [
      { id: 7, name: 'Fractions', strand: '', school_choice: '', term: null },
      { id: 8, name: 'Decimals', strand: '', school_choice: '', term: null },
      { id: 9, name: 'Shapes', strand: '', school_choice: '', term: null },
    ],
    lessons: [lesson(1, 7, true), lesson(2, 7, true), lesson(3, 8, true), lesson(4, 8, false)],
    resources: [resource('a', 'notes', 9)],
  });
  it("picks a topic's resources and lessons", () => {
    expect(onTopic(p, 7).lessons.map((l) => l.id)).toEqual([1, 2]);
    expect(onTopic(p, 9).resources.map((r) => r.id)).toEqual(['a']);
  });
  it('is done when every lesson on it was attended, partial when some were, and not started otherwise', () => {
    expect([7, 8, 9].map((t) => topicStatus(p, t))).toEqual(['done', 'partial', 'none']);
    // Work handed in on a topic starts it, though no lesson on it was attended (audit A09).
    expect(topicStatus({ ...p, topics: p.topics.map((t) => ({ ...t, started: t.id === 9 })) }, 9)).toBe('partial');
  });
  it('keeps one unnamed group, numbered in order, when the subject has no strands', () => {
    expect(strandGroups(p.topics)).toEqual([{ strand: '', topics: [{ topic: p.topics[0], number: 1 }, { topic: p.topics[1], number: 2 }, { topic: p.topics[2], number: 3 }] }]);
  });
  it("groups a subject's topics by strand in the curriculum's order, numbering each strand from 1", () => {
    const cre = { id: 1, name: 'Enriched in the Spirit', strand: 'Christian Religious Education', school_choice: '', term: null };
    const cre2 = { id: 2, name: 'Serving Others', strand: 'Christian Religious Education', school_choice: '', term: null };
    const ire = { id: 3, name: 'Hypocrites', strand: 'Islamic Religious Education', school_choice: '', term: null };
    const other = { id: 4, name: 'Revision', strand: '', school_choice: '', term: null };
    expect(strandGroups([cre, cre2, ire, other])).toEqual([
      { strand: 'Christian Religious Education', topics: [{ topic: cre, number: 1 }, { topic: cre2, number: 2 }] },
      { strand: 'Islamic Religious Education', topics: [{ topic: ire, number: 1 }] },
      { strand: '', topics: [{ topic: other, number: 1 }] },
    ]);
  });
});

describe('continueFor', () => {
  const p = page({ resources: [resource('a', 'textbook'), resource('b', 'video')], lessons: [lesson(1, null, true), lesson(2, null, false)] });
  it('resumes the item of the subject the learner is furthest into, short of finished', () => {
    expect(continueFor(p, new Map([['a', 26], ['b', 60], ['z', 90]]))).toEqual({ kind: 'item', resource: p.resources[1], percent: 60 });
  });
  it('otherwise starts the next recorded lesson not attended', () => {
    expect(continueFor(p, new Map([['a', 100]]))).toEqual({ kind: 'lesson', lesson: p.lessons[1] });
  });
  it('has nothing when everything is done', () => {
    expect(continueFor(page({ lessons: [lesson(1, null, true)] }), new Map())).toBeNull();
  });
});

describe('lessonShare', () => {
  it("gives the share of a class's lessons attended, or null with none", () => {
    expect(lessonShare({ lessons: 4, done: 1 })).toBe(0.25);
    expect(lessonShare({ lessons: 0, done: 0 })).toBeNull();
  });
});

describe('levelLabel', () => {
  it('spells a class level out as the reference does', () => {
    expect(['P6', 'S3', 'Primary 1', 'Baby Class'].map(levelLabel)).toEqual(['Primary 6', 'Senior 3', 'Primary 1', 'Baby Class']);
  });
});
