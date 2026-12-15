/**
 * Teach › Studio on the Go API: the teacher's draft (GET /api/v1/teacher/courses/{id}/), its files and the curriculum
 * subjects Studio builds from (GET /api/v1/teacher/courses/studio/), drawn in the approved design's shape. Studio
 * builds from Maple's own curriculum without AI, so real builds say what happens in plain words (owner's choice A,
 * 15 Dec 2026); everything else keeps the design.
 */
import { iconArt, type Picture } from '@/components/picture';
import { fileSize } from '@/features/teacher/library/library-data';
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';
import type { TeacherDest } from '@/lib/teacher-home';
import type { LevelTone, StudioLevel, StudioNew } from '@/mock/teacher-studio';

import { type ApiChange, statusLabel } from '../course/course-data';
import { STUDIO_FRAME } from './studio-frame';

type ApiCourse = components['schemas']['TeacherCourse'];
type ApiFile = components['schemas']['TeacherCourseFile'];
export type ApiChoice = components['schemas']['TeacherStudioChoice'];
type ApiLessonRef = ApiCourse['modules'][number]['lessons'][number];

const EDITOR = '/teach/course-editor';
/** Templates are the teacher's own subjects, at most this many. */
const MAX_TEMPLATES = 6;

const WORDS: StudioNew['words'] = {
  sideTitle: 'Subject Studio',
  title: 'Create a New Subject',
  subtitle: 'Choose a subject and class, and Maple builds a three-level draft from its curriculum.',
  how: [
    'Choose the subject and class level. Your own classes come first.',
    "Maple puts the curriculum's topics in order in three levels, one lesson for each topic, tagged with its competency.",
    'Add your file, link or notes, check everything, change what you like, then publish. Nothing goes live until you say so.',
  ],
  phoneTitle: 'Subject Studio',
  phoneSub: "Build a subject from Maple's curriculum in seconds.",
  processing: 'Building Your Draft',
  processingSub: "Maple builds the draft from its curriculum topics for the subject you chose.",
  building: 'Building your draft…',
  buildingSub: 'This takes a few seconds.',
  done: 'Draft ready to review!',
  reviewWaiting: 'Your draft appears here as soon as it is built.',
  reviewDone: "Your draft is built from Maple's curriculum. Edit the lessons, quizzes and settings before publishing.",
  search: 'Search documents, topics, or subjects...',
  times: false,
};

const STEPS: StudioNew['steps'] = [
  { label: 'Reading the curriculum topics...', phone: 'Reading topics...', at: 2 },
  { label: 'Putting the topics in order...', phone: 'Ordering topics...', at: 8 },
  { label: 'Splitting them into three levels...', phone: 'Making three levels...', at: 18 },
  { label: 'Making a lesson for each topic...', phone: 'Making lessons...', at: 32 },
  { label: 'Adding objectives and competency tags...', phone: 'Adding competency tags...', at: 45 },
  { label: 'Saving your draft...', phone: 'Done!', at: 58 },
];

const LEVEL_LOOK: readonly { tag: string; tone: LevelTone }[] = [
  { tag: 'Beginner', tone: 'green' },
  { tag: 'Intermediate', tone: 'blue' },
  { tag: 'Advanced', tone: 'purple' },
];

const TYPE: Readonly<Record<ApiLessonRef['type'], string>> = { video: 'Video', reading: 'Reading', quiz: 'Quiz', interactive: 'Interactive', live: 'Live' };

const hasQuiz = (l: ApiLessonRef) => l.questions > 0 || l.kind === 'quiz';

function lessonKind(l: ApiLessonRef): string {
  const type = TYPE[l.type];
  return l.questions > 0 && l.type !== 'quiz' ? `${type} + Quiz` : type;
}

function levelsFromApi(c: ApiCourse): StudioLevel[] {
  return c.modules.map((m, i) => ({
    name: m.title,
    ...LEVEL_LOOK[Math.min(i, LEVEL_LOOK.length - 1)],
    lessons: m.lessons.length,
    quizzes: m.lessons.filter(hasQuiz).length,
    items: m.lessons.map((l) => ({ title: l.title, kind: lessonKind(l), minutes: l.minutes, questions: l.questions })),
  }));
}

function competenciesFromApi(c: ApiCourse): StudioNew['competencies'] {
  return c.modules.flatMap((m, i) =>
    m.lessons.flatMap((l) => (l.topic ? [{ code: l.topic.code || l.topic.name, name: l.topic.competency || l.topic.name, level: i + 1 }] : [])),
  );
}

function fileLook(f: ApiFile): { kind: string; icon: IconName } {
  if (f.content_type === 'application/pdf') return { kind: 'PDF', icon: 'notes' };
  if (f.content_type.startsWith('image/')) return { kind: 'Image', icon: 'gallery' };
  if (f.content_type.startsWith('video/')) return { kind: 'Video', icon: 'playFill' };
  return { kind: 'Document', icon: 'book' };
}

function resourcesFromApi(files: readonly ApiFile[]): StudioNew['resources'] {
  return files
    .filter((f) => f.listed)
    .map((f) => {
      const look = fileLook(f);
      return { title: f.title, detail: `${look.kind} · ${fileSize(f.size)}`, icon: look.icon };
    });
}

// The Settings tab's three rows and the course fields each option sets.
const WHO: readonly ApiCourse['enrol'][] = ['invite', 'my_classes', 'anyone'];
const PRICES: readonly number[] = [0, 25_000, 50_000];
const PASS: readonly number[] = [50, 60, 70];

function settingsFromApi(base: StudioNew['settings'], c: ApiCourse | null): StudioNew['settings'] {
  if (!c) return base;
  const price = c.price_kind === 'free' ? 0 : c.price_ugx;
  const at = [WHO.indexOf(c.enrol), PRICES.indexOf(price), PASS.indexOf(c.quiz_pass)];
  return base.map((row, i) => ({ ...row, at: at[i] === -1 ? undefined : at[i] }));
}

/** The course change a Settings choice makes. */
export function settingChange(row: number, option: number): ApiChange | null {
  if (row === 0) return { enrol: WHO[option] };
  if (row === 1) return PRICES[option] === 0 ? { price_kind: 'free', price_ugx: 0 } : { price_kind: 'once', price_ugx: PRICES[option] };
  if (row === 2) return { quiz_pass: PASS[option] };
  return null;
}

export const choiceKey = (c: ApiChoice): string => `${c.subject_id}:${c.class_level_id}`;
export const choiceLabel = (c: ApiChoice): string => `${c.subject} · ${c.level}${c.mine ? ' (your class)' : ''}`;

/** What a link or pasted notes add to the draft's first lesson notes; null for anything else. */
export function sourceNotes(source: string, detail?: string): string | null {
  if (detail) return detail;
  if (/^https?:\/\//i.test(source)) return `Source link: ${source}`;
  return null;
}

export interface StudioRecords {
  course: ApiCourse | null;
  files: readonly ApiFile[];
  choices: readonly ApiChoice[];
  /** Turns the API's file paths into links the app can open. */
  link?: (path: string) => string;
}

/** The design's Studio, drawn from the teacher's draft and Maple's curriculum. */
export function studioFromApi({ course, files, choices, link = (path) => path }: StudioRecords): StudioNew {
  const cover: Picture = course?.cover_url ? { uri: link(course.cover_url) } : iconArt('book', 'blue');
  const first = course?.modules.flatMap((m) => m.lessons)[0];
  return {
    ...STUDIO_FRAME,
    words: WORDS,
    steps: STEPS,
    sampleFile: '',
    course: {
      title: course?.title ?? 'No subject built yet',
      status: course ? statusLabel(course.status) : 'Draft',
      description: course?.description ?? 'Choose a subject and class above to build your first draft.',
      lessons: course?.lessons ?? 0,
      board: course?.board || 'Maple curriculum',
      subject: course?.subject ?? '',
      cover,
    },
    objectives: course?.objectives ?? [],
    levels: course ? levelsFromApi(course) : [],
    lesson: { title: first?.title ?? 'No lessons yet', length: `${first?.minutes ?? 0} min`, video: cover },
    quiz: null,
    competencies: course ? competenciesFromApi(course) : [],
    resources: resourcesFromApi(files),
    settings: settingsFromApi(STUDIO_FRAME.settings, course),
    editTo: (course ? `${EDITOR}?course=${course.id}` : EDITOR) as TeacherDest,
    templates: choices
      .filter((c) => c.mine)
      .slice(0, MAX_TEMPLATES)
      .map((c) => ({ title: `${c.subject} ${c.level}`, detail: `${c.topics} topics · three levels · your class`, key: choiceKey(c) })),
    promo: {
      robot: STUDIO_FRAME.robot,
      spark: STUDIO_FRAME.spark,
      title: "Build a subject\nfrom Maple's\ncurriculum in seconds.",
      points: ['Every topic in order', 'Three levels', 'Competency tags', 'Your files, links and notes', 'Edit before you publish'],
    },
  };
}
