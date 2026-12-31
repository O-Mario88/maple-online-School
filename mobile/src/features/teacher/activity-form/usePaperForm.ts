/**
 * The activity form for a past paper: an assignment that names the paper. A draft saves itself once it has a title, a
 * class and a paper; a paper already set changes only when the teacher publishes the changes.
 */
import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

import { TEACHER_GRADING_KEY } from '@/features/teacher/grading/grading-api';
import { TEACHER_HOME_KEY } from '@/features/teacher/home/home-api';
import { API_URL, api } from '@/lib/api/client';
import { useIntentKey } from '@/lib/api/use-submit';
import { assignmentKey } from '@/lib/learning/queries';

import { createSaver } from './draft-saver';
import { useFormChoices } from './form-api';
import { type ApiClass, classOf, follow, listsOf, OWN_FORMS, placeKeys } from './form-live';
import { type Draft, emptyDraft, type FormSource, type SaveState } from './form-page';
import { choiceOf, emptyPaper, movedPaper, paperBody, type PaperChoice, paperOf, paperProblems, type SetFor, setFor, type StoredPaper } from './paper-page';
import { SAVE_AFTER_MS } from './useLiveForm';

export interface PaperFormOptions {
  readonly classes: readonly ApiClass[];
  /** The paper set, or kept as a draft, that is being changed; null for a new one. */
  readonly editing: StoredPaper | null;
  /** Set work this new one starts from. */
  readonly copyOf?: StoredPaper | null;
  /** The class it was opened for, by id. */
  readonly forClass?: number | null;
  readonly onStored: (id: number) => void;
  readonly onOtherForm: (href: string) => void;
}

interface Job {
  readonly title: string;
  readonly choice: PaperChoice;
  readonly to: SetFor;
}

/** The form an activity is written on, for a teacher who chose another type here. */
const ACTIVITY_FORM = '/teach/assignments/new?type=integration';

const changedWork = (client: QueryClient) => Promise.all([['assignments'], TEACHER_GRADING_KEY, TEACHER_HOME_KEY].map((queryKey) => client.invalidateQueries({ queryKey })));

function startingDraft({ classes, editing, copyOf, forClass }: PaperFormOptions): Draft {
  const from = editing ?? copyOf ?? null;
  const id = from ? setFor(from).school_class_ids[0] : forClass;
  const cls = classes.find((c) => c.id === id);
  return {
    ...emptyDraft(),
    type: 'past_paper',
    title: editing ? editing.title : copyOf ? `${copyOf.title} (Copy)` : '',
    classId: cls ? (placeKeys(classes).get(cls.id) ?? '') : '',
    subject: cls ? String(cls.subject_id) : '',
  };
}

function startingChoice({ editing, copyOf }: PaperFormOptions, now: Date): PaperChoice {
  if (editing) return choiceOf(editing, now);
  return copyOf ? { ...emptyPaper(now), paper: choiceOf(copyOf, now).paper, timed: copyOf.paper?.timed ?? true } : emptyPaper(now);
}

export function usePaperForm(options: PaperFormOptions): FormSource {
  const { classes, editing, onStored, onOtherForm } = options;
  const client = useQueryClient();
  const intent = useIntentKey();
  const [draft, setDraft] = useState<Draft>(() => startingDraft(options));
  const [choice, setChoice] = useState<PaperChoice>(() => startingChoice(options, new Date()));
  const [work, setWork] = useState(editing);
  const [saved, setSaved] = useState<{ readonly state: SaveState; readonly why: string | null }>({ state: editing ? 'saved' : 'changed', why: null });
  const [firstClass] = useState(() => classOf(classes, draft)?.id ?? null);
  const cls = classOf(classes, draft);
  const choices = useFormChoices(cls?.id ?? null);
  const papers = useMemo(() => choices.data?.papers ?? [], [choices.data]);

  const [{ saver, store }] = useState(() => {
    let current = editing?.id ?? null;
    const write = async ({ title, choice: c, to }: Job, publish: boolean) => {
      const body = paperBody(title, c, to, publish, new Date());
      const { data, error } =
        current === null
          ? await api.POST('/api/v1/assessments/assessment/', { params: { header: { 'Idempotency-Key': intent.keyFor(body) } }, body })
          : await api.PATCH('/api/v1/assessments/assessment/{id}/', { params: { path: { id: current } }, body });
      if (error || !data) throw new Error(error?.detail ?? 'Could not save the paper.');
      const fresh = current === null;
      current = data.id;
      intent.sent();
      setWork(data);
      client.setQueryData(assignmentKey(data.id), data);
      void changedWork(client);
      if (fresh) onStored(data.id);
    };
    return { store: write, saver: createSaver<Job>({ wait: SAVE_AFTER_MS, send: (job) => write(job, false), tell: (state, why) => setSaved({ state, why }) }) };
  });
  // Leaving the page saves what the last pause had not.
  useEffect(() => () => void saver.flush(), [saver]);

  const lists = useMemo(() => listsOf(classes, choices.data ?? null, draft, API_URL), [classes, choices.data, draft]);
  const published = work?.is_published ?? false;

  /** Work set for more classes than this form shows keeps them all until the teacher chooses another class. */
  const classesFor = (c: ApiClass): SetFor => (editing && c.id === firstClass ? setFor(editing) : { class_ids: [], school_class_ids: [c.id] });
  const jobOf = (d: Draft, c: PaperChoice): Job | null => {
    const to = classOf(classes, d);
    return to && d.title.trim() && c.paper ? { title: d.title, choice: c, to: classesFor(to) } : null;
  };
  const keep = (d: Draft, c: PaperChoice) => {
    setDraft(d);
    setChoice(c);
    const job = jobOf(d, c);
    if (!published && job) saver.changed(job);
    else saver.hold();
  };

  return {
    draft,
    change: (patch) => {
      if (patch.type && patch.type !== 'past_paper') {
        onOtherForm(OWN_FORMS[patch.type] ?? ACTIVITY_FORM);
        return;
      }
      const next = follow(draft, patch, classes, choices.data ?? null);
      const now = classOf(classes, next);
      const sameSubject = !cls || (now !== null && now.subject_id === cls.subject_id && now.class_level_id === cls.class_level_id);
      keep(next, sameSubject ? choice : { ...choice, paper: '' });
    },
    lists,
    art: null,
    status: published ? 'published' : 'draft',
    saved: saved.state,
    why: saved.why ?? (choices.error ? choices.error.message : null),
    paper: {
      choice,
      papers,
      classes,
      read: cls === null || choices.data !== undefined,
      change: (patch) => {
        const next = movedPaper(choice, patch);
        const [was, now] = [paperOf({ choice, papers }), paperOf({ choice: next, papers })];
        // The paper names the work until the teacher gives it a title of their own.
        const unnamed = !draft.title.trim() || draft.title === was?.name;
        keep(unnamed && now ? { ...draft, title: now.name } : draft, next);
      },
    },
    actions: {
      publish: async () => {
        const missing = paperProblems(draft, { choice, papers })[0];
        const job = jobOf(draft, choice);
        if (missing || !job) throw new Error(missing?.says ?? 'Choose the class, its subject and the past paper.');
        await saver.now(() => store(job, true));
      },
      template: async () => undefined,
      retry: () => void saver.flush(),
      suggest: null,
    },
  };
}
