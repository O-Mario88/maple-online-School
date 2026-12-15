/**
 * The course builder on the Go API: the same Builder the design's layouts draw, with every control saving to the
 * teacher's course. Typing (a lesson's title, notes and settings) is saved a moment after the teacher stops, and
 * before they leave the lesson, save the draft or publish.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { iconArt } from '@/components/picture';
import { API_URL } from '@/lib/api/client';
import { pickUpload } from '@/lib/pick-file';
import { toast } from '@/lib/toast';
import type { BlockKind, BuilderModule, BuilderSection, CourseBuilder } from '@/mock/teacher-course';

import { useCourseActions, useLesson } from './course-api';
import {
  type ApiBlockInput,
  type ApiCourse,
  type ApiFile,
  type ApiLessonPatch,
  blockInputs,
  blocksFromApi,
  changeFromPick,
  checksFromApi,
  COMPLETION_ROWS,
  courseFromApi,
  marksFromApi,
  moduleChecks,
  moduleKey,
  modulesFromApi,
  NEW_BLOCK,
  picksFromCourse,
  pricingRows,
  quizMeta,
  resourcesFromApi,
  settingsFromLesson,
  settingsPatch,
  statusLabel,
  toInput,
} from './course-data';
import { type Builder, type CoursePicture, type LessonSettings, type LessonTab, locate, type SetupForm } from './useCourseBuilder';

const SAVE_AFTER_MS = 800;
const DOCUMENTS = '.pdf,.docx,.pptx,.xlsx,.doc,.ppt';
const IMAGES = '.png,.jpg,.jpeg';
const VIDEOS = '.mp4';
const WEB_ONLY = 'Upload files from Maple on the web for now.';

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : 'Something went wrong. Please try again.');
const absolute = (url: string): string => (/^https?:\/\//.test(url) ? url : `${API_URL.replace(/\/+$/, '')}${url}`);
const stem = (name: string): string => name.replace(/\.[^.]+$/, '');

/** "Last saved 2 minutes ago", from when the course last changed. */
function lastSaved(iso: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return 'Last saved just now';
  if (minutes < 60) return `Last saved ${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Last saved ${hours} hour${hours === 1 ? '' : 's'} ago`;
  return `Last saved ${Math.round(hours / 24)} days ago`;
}

/** A video's length in seconds, read by the browser; 0 where it can't tell. */
function videoSeconds(blob: Blob): Promise<number> {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) return Promise.resolve(0);
  return new Promise((resolve) => {
    const v = document.createElement('video');
    const url = URL.createObjectURL(blob);
    const done = (s: number) => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(s) ? Math.round(s) : 0);
    };
    v.preload = 'metadata';
    v.onloadedmetadata = () => done(v.duration);
    v.onerror = () => done(0);
    v.src = url;
  });
}

interface Pending {
  lesson: number;
  patch: ApiLessonPatch;
}

export function useLiveCourseBuilder(course: ApiCourse, files: readonly ApiFile[]): { c: CourseBuilder; b: Builder } {
  const actions = useCourseActions();
  const { changeLesson } = actions;
  const id = course.id;
  const modules0 = course.modules;
  const first = modules0[0]?.lessons[0]?.id;
  const [selected, setSelected] = useState<string>(first ? String(first) : '');
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set(modules0[0] ? [moduleKey(modules0[0].id)] : []));
  const [section, setSection] = useState<BuilderSection>('content');
  const [tab, setTab] = useState<LessonTab>('content');
  const [saved, setSaved] = useState(() => lastSaved(course.updated_at));
  // What the teacher has typed into the selected lesson and not yet saved.
  const [typed, setTyped] = useState<{ lesson: string; title?: string; notes?: string; settings?: LessonSettings }>({ lesson: '' });
  const pending = useRef<Pending | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const lessonQuery = useLesson(selected ? Number(selected) : null);
  const lesson = lessonQuery.data && String(lessonQuery.data.id) === selected ? lessonQuery.data : undefined;
  const mine = typed.lesson === selected ? typed : { lesson: selected };

  const fileUrl = useCallback((fid: number | null | undefined) => {
    const f = fid == null ? undefined : files.find((x) => x.id === fid);
    return f ? absolute(f.url) : undefined;
  }, [files]);
  const coverUrl = course.cover_url ? absolute(course.cover_url) : undefined;
  const cover: CoursePicture = coverUrl ? { uri: coverUrl } : iconArt('image', 'teal');
  const c = useMemo(() => courseFromApi(course, cover), [course, coverUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  const modules: BuilderModule[] = useMemo(() => {
    const all = modulesFromApi(modules0);
    if (mine.title === undefined) return all;
    return all.map((m) => ({ ...m, lessons: m.lessons.map((l) => (l.id === selected ? { ...l, title: mine.title ?? l.title } : l)) }));
  }, [modules0, mine.title, selected]);
  const order = useMemo(() => modules.flatMap((m) => m.lessons.map((l) => l.id)), [modules]);
  const current = locate(modules, selected) ?? (order[0] ? locate(modules, order[0]) : null);

  const run = useCallback(async (fn: () => Promise<unknown>, done?: string) => {
    try {
      await fn();
      setSaved('Last saved just now');
      if (done) toast(done);
    } catch (e) {
      toast(messageOf(e));
    }
  }, []);

  /** Sends what the teacher typed, if anything is waiting. */
  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const p = pending.current;
    pending.current = null;
    if (!p) return;
    try {
      await changeLesson(id, p.lesson, p.patch);
      setSaved('Last saved just now');
    } catch (e) {
      toast(messageOf(e));
    }
  }, [changeLesson, id]);
  useEffect(() => () => void flush(), [flush]);

  const type = (patch: ApiLessonPatch, shown: Partial<typeof typed>) => {
    if (!selected) return;
    const lessonId = Number(selected);
    setTyped((prev) => ({ ...(prev.lesson === selected ? prev : { lesson: selected }), ...shown }));
    if (pending.current && pending.current.lesson !== lessonId) void flush();
    pending.current = { lesson: lessonId, patch: { ...(pending.current?.patch ?? {}), ...patch } };
    setSaved('Unsaved changes');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_AFTER_MS);
  };

  const select = (next: string) => {
    void flush();
    setSelected(next);
    const at = locate(modules, next);
    if (at) setOpen((prev) => new Set(prev).add(at.module.id));
    setSection('content');
  };
  const step = (by: number) => {
    const next = order[order.indexOf(current?.lesson.id ?? '') + by];
    if (next) select(next);
  };
  const toggleModule = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const apiModule = (key: string) => modules0.find((m) => moduleKey(m.id) === key);
  const orderBody = (list: readonly BuilderModule[]) => list.map((m) => ({ id: Number(m.id.slice(1)), lessons: m.lessons.map((l) => Number(l.id)) }));

  const addModule = () =>
    void run(async () => {
      const m = await actions.addModule(id, 'New module');
      setOpen((prev) => new Set(prev).add(moduleKey(m.id)));
    }, 'New module added at the end. Rename it in Subject Setup.');
  const addLesson = (key?: string) =>
    void run(async () => {
      const m = apiModule(key ?? current?.module.id ?? '') ?? modules0[0];
      if (!m) return;
      const l = await actions.addLesson(id, m.id, 'New lesson');
      setOpen((prev) => new Set(prev).add(moduleKey(m.id)));
      select(String(l.id));
    }, 'New lesson added. Give it a title in Lesson Settings.');
  const moveLesson = (lessonId: string, by: number) =>
    void run(async () => {
      const at = locate(modules, lessonId);
      if (!at) return;
      const to = at.lessonIndex + by;
      if (to < 0 || to >= at.module.lessons.length) return;
      const lessons = [...at.module.lessons];
      [lessons[at.lessonIndex], lessons[to]] = [lessons[to], lessons[at.lessonIndex]];
      await actions.order(id, orderBody(modules.map((m) => (m.id === at.module.id ? { ...m, lessons } : m))));
    });
  const renameLesson = (title: string) => type({ title }, { title });
  const deleteLesson = () => {
    if (!current || order.length <= 1) return;
    const i = order.indexOf(current.lesson.id);
    const fallback = order[i - 1] ?? order[i + 1];
    const gone = current.lesson;
    void run(async () => {
      pending.current = null;
      await actions.removeLesson(id, Number(gone.id));
      setSelected(fallback);
    }, `“${gone.title}” deleted.`);
  };
  const duplicateLesson = () => {
    if (!current || !lesson) return;
    const at = current;
    const from = lesson;
    void run(async () => {
      await flush();
      const m = apiModule(at.module.id);
      if (!m) return;
      const copy = await actions.addLesson(id, m.id, `${at.lesson.title} (copy)`, at.lesson.kind);
      const { type: t, minutes, done_rule, downloads, comments, in_nav, notes } = from;
      await actions.changeLesson(id, copy.id, { type: t, minutes, done_rule, downloads, comments, in_nav, notes });
      if (from.blocks.length) await actions.blocks(id, copy.id, from.blocks.map(toInput));
      if (from.questions.length) await actions.questions(id, copy.id, from.questions.map(({ question, answer, options }) => ({ question, answer, options })));
      const lessons = [...at.module.lessons];
      lessons.splice(at.lessonIndex + 1, 0, { id: String(copy.id), title: copy.title, kind: copy.kind });
      await actions.order(id, orderBody(modules.map((x) => (x.id === at.module.id ? { ...x, lessons } : x))));
      setSelected(String(copy.id));
    }, 'Lesson duplicated. You are now editing the copy.');
  };

  // The selected lesson's content.
  const apiBlocks = lesson?.blocks ?? [];
  const blocks = lesson ? blocksFromApi(lesson, files) : [];
  const video = apiBlocks.find((b) => b.kind === 'video');
  const poster = fileUrl(video?.poster_file_id);
  const saveBlocks = (list: ApiBlockInput[], done?: string) =>
    void run(async () => {
      if (lesson) await actions.blocks(id, lesson.id, list);
    }, done);
  const pick = async (accept: string) => {
    if (!pickUpload) {
      toast(WEB_ONLY);
      return null;
    }
    return pickUpload(accept);
  };

  const uploadVideo = () =>
    void run(async () => {
      if (!lesson) return;
      const file = await pick(VIDEOS);
      if (!file) return;
      const [up, seconds] = await Promise.all([actions.upload(id, { file, lessonId: lesson.id, listed: false }), videoSeconds(file.blob)]);
      const list = apiBlocks.map(toInput);
      const at = list.findIndex((b) => b.kind === 'video');
      const next = { kind: 'video' as const, title: lesson.title, file_id: up.id, seconds, marks: [] };
      if (at >= 0) list[at] = { ...list[at], file_id: up.id, seconds: seconds || list[at].seconds };
      else list.unshift(next);
      await actions.blocks(id, lesson.id, list);
    }, 'Video uploaded. Add timestamps so learners can jump to each part.');

  const addBlock = (kind: BlockKind) => {
    if (!lesson) return;
    if (kind === 'video' && !video) return uploadVideo();
    const done = `${NEW_BLOCK[kind].prefix} block added to the end of this lesson.`;
    if (kind === 'pdf' || kind === 'image') {
      void run(async () => {
        const file = await pick(kind === 'pdf' ? DOCUMENTS : IMAGES);
        if (!file) return;
        const up = await actions.upload(id, { file, lessonId: lesson.id, listed: kind === 'pdf' });
        await actions.blocks(id, lesson.id, [...apiBlocks.map(toInput), { kind, title: stem(file.name), file_id: up.id }]);
        toast(done);
      });
      return;
    }
    saveBlocks([...apiBlocks.map(toInput), { kind, title: NEW_BLOCK[kind].title }], done);
  };
  const moveBlock = (index: number, by: number) => {
    const ids = blocks.map((b) => b.id);
    const to = index + by;
    if (to < 0 || to >= ids.length) return;
    [ids[index], ids[to]] = [ids[to], ids[index]];
    saveBlocks(blockInputs(apiBlocks, ids));
  };
  const removeBlock = (blockId: string) =>
    saveBlocks(
      blockInputs(
        apiBlocks,
        blocks.map((b) => b.id).filter((x) => x !== blockId),
      ),
      'Block removed from this lesson.',
    );
  const withMarks = (marks: NonNullable<ApiBlockInput['marks']>, done: string) =>
    saveBlocks(
      apiBlocks.map((b) => (b === video ? { ...toInput(b), marks } : toInput(b))),
      done,
    );
  const addMark = (at: number, label: string) =>
    withMarks(
      [...(video?.marks ?? []).filter((m) => m.at !== at), { at, label, kind: 'moment' as const }].sort((a, b) => a.at - b.at),
      'Timestamp added. Learners can jump straight to it.',
    );
  const removeMark = (at: number) => withMarks((video?.marks ?? []).filter((m) => m.at !== at), 'Timestamp removed.');

  const settings = mine.settings ?? (lesson ? settingsFromLesson(lesson) : { type: c.settings.types[0], duration: '0 minutes', completion: c.settings.completion[0], toggles: {} });
  const updateSettings = (patch: Partial<LessonSettings>) => {
    const next = { ...settings, ...patch };
    type(settingsPatch(next), { settings: next });
  };
  const notes = mine.notes ?? lesson?.notes ?? '';

  const objectives = course.objectives;
  const saveObjectives = (list: string[], done?: string) => void run(() => actions.objectives(id, list), done);
  const change = (body: Parameters<typeof actions.change>[1], done?: string) => void run(() => actions.change(id, body), done);

  const b: Builder = {
    modules,
    open,
    toggleModule,
    addModule,
    addLesson,
    moveLesson,
    duplicateLesson,
    deleteLesson,
    renameLesson,
    current,
    select,
    step,
    order,
    lessonCount: course.checks.lessons,
    blocks,
    addBlock,
    moveBlock,
    removeBlock,
    marks: marksFromApi(video?.marks ?? []),
    addMark,
    removeMark,
    hasVideo: video !== undefined,
    uploadVideo,
    lessonSettings: settings,
    updateSettings,
    status: statusLabel(course.status),
    saved,
    saveDraft: () =>
      void run(async () => {
        await flush();
      }, 'Draft saved. Nothing is visible to learners yet.'),
    publish: () =>
      void run(async () => {
        await flush();
        const out = await actions.publish(id);
        toast(out.status === 'published' ? 'Your subject’s listing is updated.' : 'Sent for a quick quality check. It goes live once approved.');
      }),
    section,
    setSection: (s: BuilderSection) => {
      void flush();
      setSection(s);
    },
    tab,
    setTab,
    video: { frame: poster ? { uri: poster } : cover, length: video?.seconds ?? 0 },
    notes,
    setNotes: (text: string) => type({ notes: text }, { notes: text }),
    questions: (lesson?.questions ?? []).map((q) => ({ q: q.question, a: q.answer })),
    objectives,
    addObjective: (text: string) => saveObjectives([...objectives, text]),
    removeObjective: (index: number) => saveObjectives(objectives.filter((_, j) => j !== index)),
    resources: resourcesFromApi(files, course),
    uploadResource: () =>
      void run(async () => {
        const file = await pick(DOCUMENTS);
        if (!file) return;
        const up = await actions.upload(id, { file, title: file.name });
        toast(`Uploaded ${up.title}`);
      }),
    checks: checksFromApi(course.checks),
    choices: { pricing: pricingRows(course), completion: COMPLETION_ROWS },
    picks: picksFromCourse(course),
    pick: (group, row, option) => change(changeFromPick(course, group, row, option)),
    quizMeta: (l) => {
      const ref = modules0.flatMap((m) => m.lessons).find((x) => String(x.id) === l.id);
      return ref ? quizMeta(ref, course.quiz_pass) : '';
    },
    moduleChecks: (m) => {
      const api = apiModule(m.id);
      return api ? moduleChecks(api) : '';
    },
    saveSetup: (form: SetupForm) => change(form, 'Subject setup saved.'),
    changeCover: () =>
      void run(async () => {
        const file = await pick(IMAGES);
        if (!file) return;
        const up = await actions.upload(id, { file, title: 'Subject cover', listed: false });
        await actions.change(id, { cover_file_id: up.id });
      }, 'Cover changed.'),
    duplicateCourse: () => void run(() => actions.duplicate(id), 'A copy of this subject was saved to your drafts.'),
    archiveCourse: () => toast('Archiving subjects isn’t available yet. A draft stays private to you.'),
  };
  return { c, b };
}
