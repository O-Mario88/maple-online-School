/**
 * Teach › Course editor on the Go API: the teacher's course (GET /api/v1/teacher/courses/{id}/), its lessons and
 * files mapped onto the shape the approved design draws. The design's fixed copy (its sections, block kinds, lesson
 * types and choices) and its block pictures live here, so real builds never read the sample module.
 */
import { Maple } from '@/constants/maple';
import { fileSize } from '@/lib/format/file-size';
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';
import type { TeacherDest } from '@/lib/teacher-home';
import type { BlockKind, BuilderLesson, BuilderModule, BuilderSection, ContentBlock, CourseBuilder, Mark } from '@/mock/teacher-course';

import { iconArt, type Picture } from '@/components/picture';

import type { ChoiceRow, CoursePicture, CourseResource, LessonSettings } from './useCourseBuilder';

export type ApiCourse = components['schemas']['TeacherCourse'];
export type ApiLesson = components['schemas']['TeacherCourseLesson'];
export type ApiBlock = components['schemas']['TeacherCourseBlock'];
export type ApiBlockInput = components['schemas']['TeacherCourseBlockInput'];
export type ApiMark = components['schemas']['TeacherCourseMark'];
export type ApiFile = components['schemas']['TeacherCourseFile'];
export type ApiChange = components['schemas']['TeacherCourseChange'];
type ApiModule = components['schemas']['TeacherCourseModule'];
type ApiLessonRef = components['schemas']['TeacherCourseLessonRef'];
type ApiChecks = components['schemas']['TeacherCourseChecks'];
export type ApiLessonPatch = Partial<Pick<ApiLesson, 'title' | 'notes' | 'type' | 'minutes' | 'done_rule' | 'downloads' | 'comments' | 'in_nav'>>;

/** The suggested prices the Price choice offers until the teacher sets their own (UGX). */
const SUGGESTED_ONCE = 45_000;
const SUGGESTED_MONTHLY = 15_000;

const NAV: { key: BuilderSection; label: string; icon: IconName }[] = [
  { key: 'setup', label: 'Subject Setup', icon: 'settings' },
  { key: 'content', label: 'Content Builder', icon: 'edit' },
  { key: 'objectives', label: 'Learning Objectives', icon: 'flag' },
  { key: 'quizzes', label: 'Quizzes & Assessments', icon: 'clipboard' },
  { key: 'resources', label: 'Resources & Downloads', icon: 'download' },
  { key: 'pricing', label: 'Pricing & Access', icon: 'lock' },
  { key: 'completion', label: 'Completion Settings', icon: 'check' },
  { key: 'publish', label: 'Preview & Publish', icon: 'eye' },
];

/** The block palette, drawn as the design's icon tiles (mock/icon-art.ts gives the sample build the same ones). */
const PALETTE: { kind: BlockKind; label: string; icon: Picture }[] = [
  { kind: 'video', label: 'Video', icon: iconArt('video', 'red') },
  { kind: 'text', label: 'Text / Notes', icon: iconArt('transcript', 'blue') },
  { kind: 'image', label: 'Image', icon: iconArt('image', 'teal') },
  { kind: 'pdf', label: 'PDF / File', icon: iconArt('doc', 'red') },
  { kind: 'quiz', label: 'Quiz Question', icon: iconArt('clipboard', 'green') },
  { kind: 'interactive', label: 'Interactive\nActivity', icon: iconArt('pointer', 'blue') },
  { kind: 'youtube', label: 'YouTube Video', icon: iconArt('playFill', 'red') },
  { kind: 'drive', label: 'Google Drive', icon: iconArt('cloud', 'teal') },
  { kind: 'link', label: 'Web Link', icon: iconArt('link', 'blue') },
  { kind: 'discussion', label: 'Discussion\nPrompt', icon: iconArt('chat', 'amber') },
];

/** What a newly added block of each kind starts as. */
export const NEW_BLOCK: Record<BlockKind, Omit<ContentBlock, 'id' | 'kind'>> = {
  video: { prefix: 'Video', title: 'New video', meta: 'Upload pending' },
  text: { prefix: 'Text', title: 'New notes' },
  image: { prefix: 'Image', title: 'New image' },
  pdf: { prefix: 'PDF', title: 'New file', meta: 'Upload pending' },
  quiz: { prefix: 'Quiz', title: 'New question', meta: '1 question' },
  interactive: { prefix: 'Interactive', title: 'New activity' },
  youtube: { prefix: 'YouTube', title: 'Paste a video link' },
  drive: { prefix: 'Google Drive', title: 'Choose a Drive file' },
  link: { prefix: 'Link', title: 'Paste a web link' },
  discussion: { prefix: 'Discussion', title: 'New question for the class' },
};

const TYPES: readonly (readonly [ApiLesson['type'], string])[] = [
  ['video', 'Video Lesson'],
  ['reading', 'Reading'],
  ['quiz', 'Quiz'],
  ['interactive', 'Interactive Activity'],
  ['live', 'Live Class'],
];
const DONE_RULES: readonly (readonly [ApiLesson['done_rule'], string])[] = [
  ['watch_80', 'Watch at least 80%'],
  ['watch_all', 'Watch the whole video'],
  ['pass_quiz', 'Pass the lesson quiz'],
  ['open', 'Open the lesson'],
];
const TOGGLES: { key: string; label: string; icon: IconName; on: boolean }[] = [
  { key: 'downloads', label: 'Allow downloads', icon: 'download', on: true },
  { key: 'comments', label: 'Enable comments', icon: 'chat', on: true },
  { key: 'nav', label: 'Show in subject navigation', icon: 'list', on: true },
];

const ACCESS: readonly (readonly [ApiCourse['access'], string])[] = [
  ['lifetime', 'Lifetime'],
  ['term', 'This term only'],
  ['six_months', '6 months'],
];
const ENROL: readonly (readonly [ApiCourse['enrol'], string])[] = [
  ['anyone', 'Anyone on Maple'],
  ['my_classes', 'Only my classes'],
  ['invite', 'Invite link only'],
];
const VIDEO_DONE: readonly (readonly [ApiCourse['video_done'], string])[] = [
  [80, 'Watch 80%'],
  [100, 'Watch it all'],
  [0, 'Open it'],
];
const PASS_MARKS = [50, 60, 70] as const;
const CERTIFICATES: readonly (readonly [ApiCourse['certificate'], string])[] = [
  ['all_modules', 'On finishing every module'],
  ['final_quiz', 'On passing the final quiz'],
  ['none', 'No certificate'],
];

const MARK_LOOK: Record<ApiMark['kind'], { icon: IconName; color: string }> = {
  intro: { icon: 'playFill', color: Maple.blue },
  objectives: { icon: 'flag', color: Maple.error },
  concept: { icon: 'bolt', color: Maple.warning },
  example: { icon: 'check', color: Maple.successText },
  practice: { icon: 'hand', color: Maple.blue },
  mistakes: { icon: 'alert', color: Maple.warning },
  summary: { icon: 'check', color: Maple.successText },
  moment: { icon: 'bookmark', color: Maple.blue },
};

const STATUS: Record<ApiCourse['status'], string> = { draft: 'Draft', review: 'In review', published: 'Published' };

export const statusLabel = (s: ApiCourse['status']): string => STATUS[s];

const ugx = (n: number) => `UGX ${n.toLocaleString('en-US')}`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "12:35", as the design writes a video's length. */
export const videoLength = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** Where a lesson opens as a learner sees it: the course's own lesson, or the sample's in the design. */
export function lessonPreview(coursePreview: TeacherDest, lesson: string | number | undefined): TeacherDest {
  const course = typeof coursePreview === 'string' ? /[?&]course=(\d+)/.exec(coursePreview)?.[1] : undefined;
  return course && lesson !== undefined ? (`/learn/lesson?id=${lesson}&course=${course}` as TeacherDest) : '/learn/lesson';
}

export const moduleKey = (id: number): string => `m${id}`;

/** The Price, Access and Who can enrol choices, with the course's own price where it has one. */
export function pricingRows(c: Pick<ApiCourse, 'price_kind' | 'price_ugx'>): ChoiceRow[] {
  const once = c.price_kind === 'once' && c.price_ugx > 0 ? c.price_ugx : SUGGESTED_ONCE;
  const monthly = c.price_kind === 'monthly' && c.price_ugx > 0 ? c.price_ugx : SUGGESTED_MONTHLY;
  return [
    { label: 'Price', options: ['Free for my classes', `${ugx(once)} one-time`, `${ugx(monthly)} a month`] },
    { label: 'Access', options: ACCESS.map(([, l]) => l) },
    { label: 'Who can enrol', options: ENROL.map(([, l]) => l) },
  ];
}

export const COMPLETION_ROWS: ChoiceRow[] = [
  { label: 'A video lesson counts as done when learners', options: VIDEO_DONE.map(([, l]) => l) },
  { label: 'Module quizzes need', options: PASS_MARKS.map((p) => `${p}% to pass`) },
  { label: 'Certificate', options: CERTIFICATES.map(([, l]) => l) },
];

function indexOf<T>(list: readonly (readonly [T, string])[], v: T): number {
  return Math.max(0, list.findIndex(([k]) => k === v));
}

/** Which option of each choice the course has picked. */
export function picksFromCourse(c: ApiCourse): Record<'pricing' | 'completion', number[]> {
  const pass = PASS_MARKS.indexOf(c.quiz_pass as (typeof PASS_MARKS)[number]);
  return {
    pricing: [['free', 'once', 'monthly'].indexOf(c.price_kind), indexOf(ACCESS, c.access), indexOf(ENROL, c.enrol)],
    completion: [indexOf(VIDEO_DONE, c.video_done), pass < 0 ? 1 : pass, indexOf(CERTIFICATES, c.certificate)],
  };
}

/** The change to save when the teacher picks an option. */
export function changeFromPick(c: ApiCourse, group: 'pricing' | 'completion', row: number, option: number): ApiChange {
  if (group === 'pricing') {
    if (row === 0) {
      if (option === 0) return { price_kind: 'free', price_ugx: 0 };
      const kind = option === 1 ? 'once' : 'monthly';
      const price = c.price_kind === kind && c.price_ugx > 0 ? c.price_ugx : kind === 'once' ? SUGGESTED_ONCE : SUGGESTED_MONTHLY;
      return { price_kind: kind, price_ugx: price };
    }
    return row === 1 ? { access: ACCESS[option][0] } : { enrol: ENROL[option][0] };
  }
  if (row === 0) return { video_done: VIDEO_DONE[option][0] };
  return row === 1 ? { quiz_pass: PASS_MARKS[option] } : { certificate: CERTIFICATES[option][0] };
}

/** Preview & Publish's checklist, in the design's words. */
export function checksFromApi(k: ApiChecks): { label: string; done: boolean }[] {
  return [
    { label: 'Every lesson has a title', done: k.lessons > 0 },
    k.cover ? { label: 'Cover image added', done: true } : { label: 'Add a cover image', done: false },
    { label: 'Price and access chosen', done: k.priced },
    k.without_notes === 0
      ? { label: 'Every lesson has notes', done: true }
      : { label: `${plural(k.without_notes, 'lesson has', 'lessons have')} no notes yet`, done: false },
  ];
}

/** A module quiz's line: its questions and the course's pass mark. */
export const quizMeta = (l: Pick<ApiLessonRef, 'questions'>, pass: number): string => `${plural(l.questions, 'question', 'questions')} · pass at ${pass}%`;

/** The line under a module's quizzes about the checks in its lessons. */
export function moduleChecks(m: Pick<ApiModule, 'lessons'>): string {
  const lessons = m.lessons.filter((l) => l.kind === 'lesson');
  if (lessons.length === 0) return 'No lessons in this module yet.';
  const checked = lessons.filter((l) => l.questions > 0);
  const sizes = new Set(checked.map((l) => l.questions));
  if (checked.length === lessons.length && sizes.size === 1) {
    return `Plus a ${checked[0].questions}-question check in each of the ${plural(lessons.length, 'lesson', 'lessons')}.`;
  }
  if (checked.length === 0) return `No checks yet in its ${plural(lessons.length, 'lesson', 'lessons')}.`;
  return `Plus a check in ${checked.length} of the ${plural(lessons.length, 'lesson', 'lessons')}.`;
}

const lessonRef = (l: ApiLessonRef): BuilderLesson => ({ id: String(l.id), title: l.title, kind: l.kind });

export const modulesFromApi = (modules: readonly ApiModule[]): BuilderModule[] =>
  modules.map((m) => ({ id: moduleKey(m.id), title: m.title, lessons: m.lessons.map(lessonRef) }));

/** The course in the design's shape; what a lesson holds comes from the builder, lesson by lesson. */
export function courseFromApi(c: ApiCourse, cover: CoursePicture): CourseBuilder {
  return {
    course: {
      title: c.title,
      status: statusLabel(c.status),
      description: c.description,
      board: c.board,
      subject: c.subject,
      lessons: c.checks.lessons,
      thumb: cover,
    },
    nav: NAV,
    modules: modulesFromApi(c.modules),
    video: { frame: cover, length: 0 },
    marks: [],
    blocks: PALETTE,
    newBlock: NEW_BLOCK,
    content: [],
    settings: { title: '', types: TYPES.map(([, l]) => l), duration: '', completion: DONE_RULES.map(([, l]) => l), toggles: TOGGLES },
    notes: '',
    quiz: [],
    sections: {
      objectives: c.objectives,
      resources: [],
      pricing: pricingRows(c).map((r) => ({ label: r.label, options: [...r.options] })),
      completion: COMPLETION_ROWS.map((r) => ({ label: r.label, options: [...r.options] })),
      checks: checksFromApi(c.checks),
    },
    preview: `/learn/course?course=${c.id}`,
  };
}

const fileMeta = (files: readonly ApiFile[], id: number | null): string | undefined => {
  const f = id === null ? undefined : files.find((x) => x.id === id);
  return f ? fileSize(f.size) : undefined;
};

/** A lesson's blocks in the design's shape, with the meta the design writes beside each. */
export function blocksFromApi(lesson: Pick<ApiLesson, 'blocks' | 'questions'>, files: readonly ApiFile[]): ContentBlock[] {
  return lesson.blocks.map((b) => {
    let meta: string | undefined = b.meta || undefined;
    if (b.kind === 'video' && b.seconds > 0) meta = videoLength(b.seconds);
    else if ((b.kind === 'pdf' || b.kind === 'image') && b.file_id !== null) meta = fileMeta(files, b.file_id) ?? meta;
    else if (b.kind === 'quiz') meta = plural(lesson.questions.length, 'question', 'questions');
    return { id: String(b.id), kind: b.kind, prefix: NEW_BLOCK[b.kind].prefix, title: b.title, ...(meta ? { meta } : {}) };
  });
}

export const toInput = (b: ApiBlock | ApiBlockInput): ApiBlockInput => ({
  kind: b.kind,
  title: b.title,
  meta: b.meta ?? '',
  file_id: b.file_id ?? null,
  poster_file_id: b.poster_file_id ?? null,
  url: b.url ?? '',
  seconds: b.seconds ?? 0,
  marks: (b.marks ?? []).map((m) => ({ at: m.at, label: m.label, kind: m.kind })),
});

/** The blocks to save, in the order given (block ids as the design keeps them). */
export function blockInputs(blocks: readonly ApiBlock[], order: readonly string[]): ApiBlockInput[] {
  const byId = new Map(blocks.map((b) => [String(b.id), b]));
  return order.flatMap((id) => {
    const b = byId.get(id);
    return b ? [toInput(b)] : [];
  });
}

/** A video's timestamps with the design's icons and colours. */
export const marksFromApi = (marks: readonly ApiMark[]): Mark[] => marks.map((m) => ({ at: m.at, label: m.label, ...MARK_LOOK[m.kind] }));

/** The lesson's settings in the design's words. */
export function settingsFromLesson(l: Pick<ApiLesson, 'type' | 'minutes' | 'done_rule' | 'downloads' | 'comments' | 'in_nav'>): LessonSettings {
  return {
    type: TYPES.find(([k]) => k === l.type)?.[1] ?? TYPES[0][1],
    duration: plural(l.minutes, 'minute', 'minutes'),
    completion: DONE_RULES.find(([k]) => k === l.done_rule)?.[1] ?? DONE_RULES[0][1],
    toggles: { downloads: l.downloads, comments: l.comments, nav: l.in_nav },
  };
}

/** The lesson change the settings ask for; a duration that isn't a number of minutes is left as it was. */
export function settingsPatch(s: LessonSettings): ApiLessonPatch {
  const minutes = /^\s*(\d{1,3})/.exec(s.duration);
  const type = TYPES.find(([, l]) => l === s.type)?.[0];
  const rule = DONE_RULES.find(([, l]) => l === s.completion)?.[0];
  return {
    ...(type ? { type } : {}),
    ...(minutes ? { minutes: Number(minutes[1]) } : {}),
    ...(rule ? { done_rule: rule } : {}),
    downloads: s.toggles.downloads ?? true,
    comments: s.toggles.comments ?? true,
    in_nav: s.toggles.nav ?? true,
  };
}

const fileIcon = (type: string): IconName => (type.startsWith('video/') ? 'video' : type.startsWith('image/') ? 'gallery' : 'notes');

/** The listed downloads with their size and where they sit ("Lesson 1.1", "Module 1" or the whole subject). */
export function resourcesFromApi(files: readonly ApiFile[], c: Pick<ApiCourse, 'modules'>): CourseResource[] {
  const where = (f: ApiFile): string => {
    for (let mi = 0; mi < c.modules.length; mi++) {
      const m = c.modules[mi];
      const li = m.lessons.findIndex((l) => l.id === f.lesson_id);
      if (li >= 0) return `Lesson ${mi + 1}.${li + 1}`;
      if (m.id === f.module_id) return `Module ${mi + 1}`;
    }
    return 'Whole subject';
  };
  return files.filter((f) => f.listed).map((f) => ({ title: f.title, detail: `${fileSize(f.size)} · ${where(f)}`, icon: fileIcon(f.content_type) }));
}
