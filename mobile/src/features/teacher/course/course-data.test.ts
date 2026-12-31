import {
  blockInputs,
  blocksFromApi,
  changeFromPick,
  checksFromApi,
  courseFromApi,
  lessonPreview,
  marksFromApi,
  moduleChecks,
  picksFromCourse,
  pricingRows,
  quizMeta,
  resourcesFromApi,
  settingsFromLesson,
  settingsPatch,
  statusLabel,
} from './course-data';

const cover = { uri: 'http://api.test/cover.jpg' };

function course(over: Record<string, unknown> = {}) {
  return {
    id: 7,
    title: 'O-Level Mathematics',
    status: 'draft' as const,
    board: 'O-Level (Cambridge)',
    subject: 'Mathematics',
    lessons: 3,
    updated_at: '2026-12-15T05:12:04+03:00',
    review_note: '',
    description: 'Complete syllabus.',
    objectives: ['Read and write whole numbers up to millions'],
    modules: [
      {
        id: 1,
        title: 'Number Systems',
        lessons: [
          { id: 11, title: 'Place Value and Rounding', kind: 'lesson' as const, questions: 5, type: 'video' as const, minutes: 12, topic: null },
          { id: 12, title: 'Factors and Multiples', kind: 'lesson' as const, questions: 5, type: 'video' as const, minutes: 12, topic: null },
          { id: 13, title: 'Module Quiz', kind: 'quiz' as const, questions: 10, type: 'quiz' as const, minutes: 10, topic: null },
        ],
      },
    ],
    price_kind: 'free' as const,
    price_ugx: 0,
    access: 'lifetime' as const,
    enrol: 'anyone' as const,
    video_done: 80 as const,
    quiz_pass: 50,
    certificate: 'all_modules' as const,
    cover_file_id: 4,
    cover_url: '/cover.jpg',
    preview: { poster_url: null, seconds: 0 },
    sample_question: null,
    item_id: null,
    published_at: null,
    checks: { lessons: 3, without_content: 2, without_notes: 2, cover: true, priced: true, ready: true },
    ...over,
  };
}

const files = [
  { id: 1, title: 'Place Value Worksheet.pdf', content_type: 'application/pdf', size: 245_000, module_id: null, lesson_id: 11, listed: true, url: '/f/1', created_at: '' },
  { id: 2, title: 'Number Systems revision notes.pdf', content_type: 'application/pdf', size: 1_200_000, module_id: 1, lesson_id: null, listed: true, url: '/f/2', created_at: '' },
  { id: 3, title: 'Formula sheet.pdf', content_type: 'application/pdf', size: 80_000, module_id: null, lesson_id: null, listed: true, url: '/f/3', created_at: '' },
  { id: 4, title: 'Subject cover.jpg', content_type: 'image/jpeg', size: 3_957, module_id: null, lesson_id: null, listed: false, url: '/f/4', created_at: '' },
];

it('opens a lesson as a learner sees it, in its own course', () => {
  expect(lessonPreview('/learn/course?course=9', '31')).toBe('/learn/lesson?id=31&course=9');
  expect(lessonPreview('/learn/course', '31')).toBe('/learn/lesson');
});

describe('the Course editor on the API', () => {
  it('draws the course in the design’s shape, with the design’s own copy', () => {
    const c = courseFromApi(course(), cover);
    expect(c.course).toMatchObject({ title: 'O-Level Mathematics', status: 'Draft', board: 'O-Level (Cambridge)', lessons: 3, thumb: cover });
    expect(c.modules[0]).toEqual({
      id: 'm1',
      title: 'Number Systems',
      lessons: [
        { id: '11', title: 'Place Value and Rounding', kind: 'lesson' },
        { id: '12', title: 'Factors and Multiples', kind: 'lesson' },
        { id: '13', title: 'Module Quiz', kind: 'quiz' },
      ],
    });
    expect(c.nav.map((n) => n.label)).toContain('Preview & Publish');
    expect(c.blocks).toHaveLength(10);
    expect(statusLabel('review')).toBe('In review');
    expect(statusLabel('published')).toBe('Published');
  });

  it('shows a lesson’s blocks with the meta the design writes', () => {
    const lesson = {
      blocks: [
        { id: 1, kind: 'video' as const, title: 'Place Value and Rounding', meta: '', file_id: null, poster_file_id: 4, url: '', seconds: 755, marks: [] },
        { id: 2, kind: 'pdf' as const, title: 'Place Value Worksheet', meta: '', file_id: 1, poster_file_id: null, url: '', seconds: 0, marks: [] },
        { id: 3, kind: 'quiz' as const, title: 'Check Your Understanding', meta: '', file_id: null, poster_file_id: null, url: '', seconds: 0, marks: [] },
        { id: 4, kind: 'text' as const, title: 'Key Concepts', meta: 'Read first', file_id: null, poster_file_id: null, url: '', seconds: 0, marks: [] },
      ],
      questions: [1, 2, 3, 4, 5].map((id) => ({ id, question: `Q${id}`, answer: 'A', options: [] })),
    };
    expect(blocksFromApi(lesson, files)).toEqual([
      { id: '1', kind: 'video', prefix: 'Video', title: 'Place Value and Rounding', meta: '12:35' },
      { id: '2', kind: 'pdf', prefix: 'PDF', title: 'Place Value Worksheet', meta: '245 KB' },
      { id: '3', kind: 'quiz', prefix: 'Quiz', title: 'Check Your Understanding', meta: '5 questions' },
      { id: '4', kind: 'text', prefix: 'Text', title: 'Key Concepts', meta: 'Read first' },
    ]);
    // Saving sends every block back as it was, in the order given.
    const inputs = blockInputs(lesson.blocks, ['2', '1', '3', '4']);
    expect(inputs.map((b) => b.title)).toEqual(['Place Value Worksheet', 'Place Value and Rounding', 'Check Your Understanding', 'Key Concepts']);
    expect(inputs[1]).toMatchObject({ kind: 'video', seconds: 755, poster_file_id: 4, file_id: null });
  });

  it('gives each timestamp the design’s icon and colour', () => {
    const marks = marksFromApi([
      { at: 0, label: 'Introduction', kind: 'intro' },
      { at: 615, label: 'Common mistakes', kind: 'mistakes' },
      { at: 700, label: 'Recap', kind: 'moment' },
    ]);
    expect(marks.map((m) => m.icon)).toEqual(['playFill', 'alert', 'bookmark']);
  });

  it('reads and writes a lesson’s settings in the design’s words', () => {
    const s = settingsFromLesson({ type: 'video', minutes: 12, done_rule: 'watch_80', downloads: true, comments: false, in_nav: true });
    expect(s).toEqual({ type: 'Video Lesson', duration: '12 minutes', completion: 'Watch at least 80%', toggles: { downloads: true, comments: false, nav: true } });
    expect(settingsPatch({ ...s, type: 'Reading', duration: '20 min', completion: 'Open the lesson' })).toEqual({
      type: 'reading',
      minutes: 20,
      done_rule: 'open',
      downloads: true,
      comments: false,
      in_nav: true,
    });
    expect(settingsPatch({ ...s, duration: 'soon' })).not.toHaveProperty('minutes');
  });

  it('lists the downloads where they sit, with sizes the way the design writes them', () => {
    expect(resourcesFromApi(files, course())).toEqual([
      { title: 'Place Value Worksheet.pdf', detail: '245 KB · Lesson 1.1', icon: 'notes' },
      { title: 'Number Systems revision notes.pdf', detail: '1.2 MB · Module 1', icon: 'notes' },
      { title: 'Formula sheet.pdf', detail: '80 KB · Whole subject', icon: 'notes' },
    ]);
  });

  it('picks the pricing and completion options the course has, and changes them', () => {
    const c = course({ price_kind: 'once', price_ugx: 60_000, enrol: 'my_classes', video_done: 100, quiz_pass: 70, certificate: 'none' });
    expect(picksFromCourse(c)).toEqual({ pricing: [1, 0, 1], completion: [1, 2, 2] });
    expect(pricingRows(c)[0].options).toEqual(['Free for my classes', 'UGX 60,000 one-time', 'UGX 15,000 a month']);
    expect(changeFromPick(c, 'pricing', 0, 2)).toEqual({ price_kind: 'monthly', price_ugx: 15_000 });
    expect(changeFromPick(c, 'pricing', 0, 0)).toEqual({ price_kind: 'free', price_ugx: 0 });
    expect(changeFromPick(c, 'pricing', 2, 2)).toEqual({ enrol: 'invite' });
    expect(changeFromPick(c, 'completion', 1, 0)).toEqual({ quiz_pass: 50 });
    expect(changeFromPick(c, 'completion', 2, 1)).toEqual({ certificate: 'final_quiz' });
  });

  it('turns the API’s checks into the design’s checklist', () => {
    expect(checksFromApi(course().checks)).toEqual([
      { label: 'Every lesson has a title', done: true },
      { label: 'Cover image added', done: true },
      { label: 'Price and access chosen', done: true },
      { label: '2 lessons have no notes yet', done: false },
    ]);
    expect(checksFromApi({ ...course().checks, cover: false, without_notes: 0 })[1]).toEqual({ label: 'Add a cover image', done: false });
    expect(checksFromApi({ ...course().checks, without_notes: 1 })[3].label).toBe('1 lesson has no notes yet');
    expect(checksFromApi({ ...course().checks, without_notes: 0 })[3]).toEqual({ label: 'Every lesson has notes', done: true });
  });

  it('writes the quiz lines from the questions and the pass mark', () => {
    const m = course().modules[0];
    expect(quizMeta(m.lessons[2], 60)).toBe('10 questions · pass at 60%');
    expect(moduleChecks(m)).toBe('Plus a 5-question check in each of the 2 lessons.');
    expect(moduleChecks({ ...m, lessons: [m.lessons[0], { ...m.lessons[1], questions: 0 }, m.lessons[2]] })).toBe('Plus a check in 1 of the 2 lessons.');
    expect(moduleChecks({ ...m, lessons: [m.lessons[2]] })).toBe('No lessons in this module yet.');
  });
});
