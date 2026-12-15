/**
 * Teach › Studio's controls on the Go API: choosing a subject and class builds a three-level draft from Maple's
 * curriculum (no AI); a file the teacher adds is uploaded to the draft, a link or pasted notes go into its first
 * lesson's notes; the review's buttons save the draft's objectives, settings and new topics, and publish it.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { API_URL } from '@/lib/api/client';
import { pickUpload } from '@/lib/pick-file';
import { toast } from '@/lib/toast';
import type { StudioNew } from '@/mock/teacher-studio';

import { useCourse, useCourseActions, useCourseFiles, useMyCourses, useStudioChoices } from '../course/course-api';
import type { StudioRun } from './StudioInput';
import type { CourseDraft } from './StudioReview';
import { type ApiChoice, choiceKey, choiceLabel, settingChange, sourceNotes, studioFromApi } from './studio-data';
import type { StudioLive } from './StudioViews';

/** Shown step-seconds per real second while the API builds, as the design's run plays. */
const SPEED = 12;
const TICK_MS = 100;
/** What a teacher may add as the draft's source file. */
const SOURCES = '.pdf,.docx,.pptx,.png,.jpg,.jpeg';
const WEB_ONLY = 'Add files from Maple on the web for now.';

/** The API answers with paths; the app opens them on the API's host. */
const absolute = (url: string): string => (/^https?:\/\//.test(url) ? url : `${API_URL.replace(/\/+$/, '')}${url}`);
const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Try again.');

/** Plays the build's steps while a call runs, stopping short of the last until it returns. */
function useBuildSteps(s: StudioNew, done: boolean) {
  const last = s.steps[s.steps.length - 1].at;
  const almost = s.steps[s.steps.length - 2].at;
  const [elapsed, setElapsed] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);
  const begin = useCallback(() => {
    stop();
    setElapsed(0);
    const began = Date.now();
    timer.current = setInterval(() => setElapsed(Math.min(((Date.now() - began) / 1000) * SPEED, almost)), TICK_MS);
  }, [almost]);
  const finish = useCallback(() => {
    stop();
    setElapsed(null);
  }, []);
  return { elapsed: elapsed ?? (done ? last : 0), running: elapsed !== null, begin, finish };
}

export function useLiveStudio(opened: number | null): StudioLive {
  const actions = useCourseActions();
  const mine = useMyCourses();
  const choices = useStudioChoices();
  const [built, setBuilt] = useState<number | null>(null);
  const id = built ?? opened ?? mine.data?.[0]?.id ?? null;
  const course = useCourse(id).data ?? null;
  const fileData = useCourseFiles(id).data;
  const files = useMemo(() => fileData ?? [], [fileData]);
  const list = useMemo(() => choices.data ?? [], [choices.data]);
  const [picked, setPicked] = useState<string | null>(null);
  const choice: ApiChoice | undefined = list.find((c) => choiceKey(c) === picked) ?? list[0];

  const s = useMemo(() => studioFromApi({ course, files, choices: list, link: absolute }), [course, files, list]);
  const steps = useBuildSteps(s, course !== null);
  const [source, setSource] = useState('');

  /** Builds the chosen subject, then adds the source to it. */
  const buildFrom = useCallback(
    async (from: ApiChoice | undefined, label: string, attach?: (course: number, firstLesson: number | undefined) => Promise<void>) => {
      if (!from) {
        toast('Maple has no curriculum topics to build from yet.');
        return;
      }
      setSource(label || choiceLabel(from));
      steps.begin();
      try {
        const out = await actions.build(from.subject_id, from.class_level_id);
        await attach?.(out.id, out.modules[0]?.lessons[0]?.id);
        setBuilt(out.id);
        toast(`Built ${out.title}: ${out.lessons} lessons in ${out.modules.length} levels. Review it below before you publish.`);
      } catch (e) {
        toast(errorText(e));
      } finally {
        steps.finish();
      }
    },
    [actions, steps],
  );

  const start = useCallback(
    (label: string, detail?: string) => {
      const notes = sourceNotes(label, detail);
      void buildFrom(choice, label, async (courseId, lesson) => {
        if (notes && lesson !== undefined) await actions.changeLesson(courseId, lesson, { notes });
      });
    },
    [actions, buildFrom, choice],
  );

  const chooseFile = useCallback(() => {
    if (!pickUpload) {
      toast(WEB_ONLY);
      return;
    }
    void (async () => {
      const file = await pickUpload(SOURCES);
      if (!file) return;
      await buildFrom(choice, file.name, async (courseId) => {
        await actions.upload(courseId, { file, title: file.name });
      });
    })();
  }, [actions, buildFrom, choice]);

  const build = useCallback(
    (key: string) => {
      setPicked(key);
      const from = list.find((c) => choiceKey(c) === key);
      void buildFrom(from, from ? choiceLabel(from) : '');
    },
    [buildFrom, list],
  );

  const run: StudioRun = {
    elapsed: steps.elapsed,
    running: steps.running,
    source,
    start,
    chooseFile,
    build,
    choice: choice
      ? { value: choiceLabel(choice), options: list.map((c) => ({ key: choiceKey(c), label: choiceLabel(c) })), choose: setPicked }
      : undefined,
  };

  /** Runs a call on the draft shown, or says there is none yet. */
  const onDraft = (call: (courseId: number) => Promise<unknown>, done?: string) => {
    if (!course) {
      toast('Choose a subject and class, then build a draft first.');
      return;
    }
    void call(course.id)
      .then(() => done && toast(done))
      .catch((e: unknown) => toast(errorText(e)));
  };

  const draft: CourseDraft = {
    levels: s.levels,
    setLevels: () => undefined,
    status: s.course.status,
    saveDraft: () => onDraft(async () => undefined, 'Saved to your drafts. Nothing is visible to learners yet.'),
    publish: () => onDraft((c) => actions.publish(c), 'Sent for a quick quality check. It goes live once approved.'),
    regenerate: () => void buildFrom(choice, choice ? choiceLabel(choice) : ''),
    addTopic: () =>
      onDraft(async (c) => {
        const last = course?.modules[course.modules.length - 1];
        if (!last) throw new Error('This draft has no level to add a topic to.');
        await actions.addLesson(c, last.id, 'New topic');
      }, 'New topic added to the last level. Open the subject builder to fill it in.'),
    saveObjectives: (items) => onDraft((c) => actions.objectives(c, items), 'Objectives saved.'),
    chooseSetting: (row, option) => {
      const change = settingChange(row, option);
      if (change) onDraft((c) => actions.change(c, change));
    },
  };

  return { s, run, draft, key: `${course?.id ?? 'none'}:${course?.updated_at ?? ''}` };
}
