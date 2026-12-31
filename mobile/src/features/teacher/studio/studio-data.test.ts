import { choiceKey, choiceLabel, settingChange, sourceNotes, studioFromApi } from './studio-data';

const topic = (code: string, competency: string) => ({ id: 1, code, name: code || 'Fractions', competency });

function course(over: Record<string, unknown> = {}) {
  return {
    id: 9,
    title: 'Mathematics S1',
    status: 'draft' as const,
    board: '',
    subject: 'Mathematics',
    lessons: 4,
    updated_at: '2026-12-15T08:00:00+03:00',
    review_note: '',
    description: "Built from Maple's Mathematics S1 curriculum: 4 topics in three levels.",
    objectives: ['Understands number bases', 'Works with fractions'],
    modules: [
      {
        id: 1,
        title: 'Level 1: Foundation',
        lessons: [
          { id: 11, title: 'Number Bases', kind: 'lesson' as const, questions: 0, type: 'reading' as const, minutes: 120, topic: topic('ma-n1', 'Understands number bases') },
          { id: 12, title: 'Fractions', kind: 'lesson' as const, questions: 3, type: 'reading' as const, minutes: 160, topic: topic('', 'Works with fractions') },
        ],
      },
      { id: 2, title: 'Level 2: Core Concepts', lessons: [{ id: 13, title: 'Equations', kind: 'lesson' as const, questions: 0, type: 'video' as const, minutes: 40, topic: null }] },
    ],
    price_kind: 'once' as const,
    price_ugx: 25_000,
    access: 'lifetime' as const,
    enrol: 'my_classes' as const,
    video_done: 80 as const,
    quiz_pass: 70,
    certificate: 'all_modules' as const,
    cover_file_id: null,
    cover_url: null,
    preview: { poster_url: null, seconds: 0 },
    sample_question: null,
    item_id: null,
    published_at: null,
    checks: { lessons: 3, without_content: 3, without_notes: 3, cover: false, priced: true, ready: false },
    ...over,
  };
}

const files = [{ id: 1, title: 'Syllabus.pdf', content_type: 'application/pdf', size: 245_000, module_id: null, lesson_id: null, listed: true, url: '/f/1', created_at: '' }];
const choices = [
  { subject_id: 3, subject: 'Mathematics', class_level_id: 5, level: 'S1', topics: 12, mine: true },
  { subject_id: 4, subject: 'Biology', class_level_id: 6, level: 'S2', topics: 9, mine: false },
];

describe('Teach › Studio on the API', () => {
  it('draws the draft in the design’s shape, with plain words for a build that uses no AI', () => {
    const s = studioFromApi({ course: course(), files, choices });
    expect(s.words.title).toBe('Create a New Subject');
    expect(JSON.stringify(s.words)).not.toMatch(/\bAI\b|60 seconds/);
    expect(s.words.times).toBe(false);
    expect(s.steps.map((x) => x.label).join(' ')).not.toMatch(/\bAI\b|quizzes/i);
    expect(s.promo.title).not.toMatch(/60 seconds/);
    expect(s.course).toMatchObject({ title: 'Mathematics S1', status: 'Draft', lessons: 4, subject: 'Mathematics', board: 'Maple curriculum' });
    expect(s.objectives).toEqual(['Understands number bases', 'Works with fractions']);
    expect(s.editTo).toBe('/teach/course-editor?course=9');
  });

  it('shows each level with its lessons, their type, length and questions', () => {
    const [one, two] = studioFromApi({ course: course(), files, choices }).levels;
    expect(one).toMatchObject({ name: 'Level 1: Foundation', tag: 'Beginner', tone: 'green', lessons: 2, quizzes: 1 });
    expect(one.items).toEqual([
      { title: 'Number Bases', kind: 'Reading', minutes: 120, questions: 0 },
      { title: 'Fractions', kind: 'Reading + Quiz', minutes: 160, questions: 3 },
    ]);
    expect(two).toMatchObject({ tag: 'Intermediate', tone: 'blue', lessons: 1, quizzes: 0 });
    expect(two.items[0].kind).toBe('Video');
  });

  it('tags each level with its topics’ competencies, files as resources, and no made-up quiz', () => {
    const s = studioFromApi({ course: course(), files, choices });
    expect(s.competencies).toEqual([
      { code: 'ma-n1', name: 'Understands number bases', level: 1 },
      { code: 'Fractions', name: 'Works with fractions', level: 1 },
    ]);
    expect(s.resources).toEqual([{ title: 'Syllabus.pdf', detail: 'PDF · 245 KB', icon: 'notes' }]);
    expect(s.quiz).toBeNull();
    expect(s.lesson).toMatchObject({ title: 'Number Bases', length: '120 min' });
  });

  it('lists the first three lessons of a level, as the design does, and counts them all', () => {
    const many = [11, 12, 13, 14].map((id) => ({ id, title: `Lesson ${id}`, kind: 'lesson' as const, questions: 0, type: 'video' as const, minutes: 20, topic: null }));
    const [one] = studioFromApi({ course: course({ modules: [{ id: 1, title: 'Number Systems', lessons: many }] }), files, choices }).levels;
    expect(one.lessons).toBe(4);
    expect(one.items.map((i) => i.title)).toEqual(['Lesson 11', 'Lesson 12', 'Lesson 13']);
  });

  it("previews the course's first video by its poster and length, and asks its first question", () => {
    const s = studioFromApi({
      course: course({ preview: { poster_url: '/poster.jpg', seconds: 755 }, sample_question: { id: 1, question: 'What is the value of 7 in 347,892?', answer: '7,000', options: [] } }),
      files,
      choices,
      link: (path) => `http://api${path}`,
    });
    expect(s.lesson).toEqual({ title: 'Number Bases', length: '12:35', video: { uri: 'http://api/poster.jpg' }, preview: '/learn/lesson?id=11&course=9' });
    expect(s.quiz).toEqual({ kind: 'Short Answer', marks: '1 mark', question: 'What is the value of 7 in 347,892?', options: ['7,000'], answer: 0 });
    const choice = studioFromApi({ course: course({ sample_question: { id: 2, question: 'Convert ¾ to a percentage.', answer: '75%', options: ['25%', '50%', '75%', '100%'] } }), files, choices });
    expect(choice.quiz).toEqual({ kind: 'Multiple Choice', marks: '1 mark', question: 'Convert ¾ to a percentage.', options: ['25%', '50%', '75%', '100%'], answer: 2 });
  });

  it('opens the settings at the course’s own choices', () => {
    const s = studioFromApi({ course: course(), files, choices });
    expect(s.settings.map((x) => x.at)).toEqual([1, 1, 2]);
    expect(settingChange(0, 2)).toEqual({ enrol: 'anyone' });
    expect(settingChange(1, 0)).toEqual({ price_kind: 'free', price_ugx: 0 });
    expect(settingChange(1, 2)).toEqual({ price_kind: 'once', price_ugx: 50_000 });
    expect(settingChange(2, 1)).toEqual({ quiz_pass: 60 });
  });

  it('offers the teacher’s own subjects as templates, and names each choice', () => {
    const s = studioFromApi({ course: course(), files, choices });
    expect(s.templates).toEqual([{ title: 'Mathematics S1', detail: '12 topics · three levels · your class', key: '3:5' }]);
    expect(choiceKey(choices[1])).toBe('4:6');
    expect(choiceLabel(choices[0])).toBe('Mathematics · S1 (your class)');
    expect(choiceLabel(choices[1])).toBe('Biology · S2');
  });

  it('waits for a first draft without inventing one', () => {
    const s = studioFromApi({ course: null, files: [], choices });
    expect(s.course).toMatchObject({ title: 'No subject built yet', lessons: 0 });
    expect(s.levels).toEqual([]);
    expect(s.editTo).toBe('/teach/course-editor');
  });

  it('keeps a pasted link or notes with the draft', () => {
    expect(sourceNotes('https://youtube.com/playlist?list=x')).toBe('Source link: https://youtube.com/playlist?list=x');
    expect(sourceNotes('Pasted notes', 'Week 1: number bases')).toBe('Week 1: number bases');
    expect(sourceNotes('Mathematics S1')).toBeNull();
  });
});

describe("Studio's design is today's page (approved 17 Dec 2026)", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- the sample is only read here
  const { studioNew } = require('@/mock/teacher-studio') as typeof import('@/mock/teacher-studio');
  const real = studioFromApi({ course: null, files: [], choices: [] });

  test('the design build says what the real build says: no AI wording', () => {
    expect(studioNew.words).toEqual(real.words);
    expect(studioNew.steps).toEqual(real.steps);
    expect(studioNew.promo).toEqual(real.promo);
    expect(JSON.stringify([studioNew.words, studioNew.steps, studioNew.promo])).not.toMatch(/\bAI\b/);
  });

  test('the design build offers the subject-and-class choice, the teacher’s own classes first', () => {
    expect(studioNew.subjects.length).toBeGreaterThan(1);
    expect(studioNew.subjects[0].label).toMatch(/\(your class\)$/);
  });

  test('a real build lists the subjects it can build from', () => {
    const c = { subject_id: 1, class_level_id: 3, subject: 'Mathematics', level: 'S3', topics: 21, mine: true };
    expect(studioFromApi({ course: null, files: [], choices: [c] }).subjects).toEqual([{ key: '1:3', label: 'Mathematics · S3 (your class)' }]);
  });
});
