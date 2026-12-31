/**
 * The activity form's draft on real data. A draft saves itself once it has a title, a class and a subject; a published
 * activity changes only when the teacher publishes the changes, so learners never meet a half-typed one.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

import type { StaffActivity } from '@/features/teacher/activities/activity-form';
import { API_URL } from '@/lib/api/client';
import { toast } from '@/lib/toast';

import { createSaver } from './draft-saver';
import { saveActivity, saveTemplate, useFormChoices } from './form-api';
import { type ApiClass, BASES_FORM, classOf, draftOf, follow, formOf, inputOf, listsOf, OWN_FORMS, savable, unfinished } from './form-live';
import { type Draft, emptyDraft, type FormSource, type SaveState } from './form-page';
import { type Approach, approachOf } from './source-page';

/** How long after the last change a draft saves itself. */
export const SAVE_AFTER_MS = 1200;

interface Job {
  readonly draft: Draft;
  readonly cls: ApiClass;
  readonly approach: Approach | null;
}

export interface LiveFormOptions {
  readonly classes: readonly ApiClass[];
  /** The activity being edited, written by this form; null for a new one. */
  readonly editing: StaffActivity | null;
  /** Told once when a new activity is first stored, so its address can name it. */
  readonly onStored: (id: number) => void;
  /** Opens the form of a type this one does not write. */
  readonly onOtherForm: (href: string) => void;
}

const isPublished = (a: StaffActivity | null): boolean => a?.status === 'published';

export function useLiveForm({ classes, editing, onStored, onOtherForm }: LiveFormOptions): FormSource {
  const client = useQueryClient();
  const [draft, setDraft] = useState<Draft>(() => draftOf(editing?.form, classes, editing?.settings?.audience.class_id ?? null) ?? emptyDraft());
  const [activity, setActivity] = useState(editing);
  const [saved, setSaved] = useState<{ readonly state: SaveState; readonly why: string | null }>({ state: editing ? 'saved' : 'changed', why: null });
  const cls = classOf(classes, draft);
  const choices = useFormChoices(cls?.id ?? null);

  const [{ saver, store }] = useState(() => {
    let current = editing;
    const write = async ({ draft: d, cls: c, approach }: Job, publish: boolean) => {
      const fresh = current === null;
      current = await saveActivity(client, current?.id ?? null, inputOf(d, c, { publish, before: current, approach }));
      setActivity(current);
      if (fresh) onStored(current.id);
    };
    return { store: write, saver: createSaver<Job>({ wait: SAVE_AFTER_MS, send: (job) => write(job, false), tell: (state, why) => setSaved({ state, why }) }) };
  });
  // Leaving the page saves what the last pause had not.
  useEffect(() => () => void saver.flush(), [saver]);

  const lists = useMemo(() => listsOf(classes, choices.data ?? null, draft, API_URL), [classes, choices.data, draft]);
  const published = isPublished(activity);

  const change = (patch: Partial<Draft>) => {
    const other = patch.type ? OWN_FORMS[patch.type] : undefined;
    if (other) {
      onOtherForm(patch.type === 'past_paper' && cls ? `${other}&class=${cls.id}` : other);
      return;
    }
    const next = follow(draft, patch, classes, choices.data ?? null);
    const nextClass = classOf(classes, next);
    if (nextClass?.by_constructs) {
      toast(`${nextClass.level} ${nextClass.subject} is scored on bases of assessment, so its activity opens on the form that has them.`);
      onOtherForm(BASES_FORM);
      return;
    }
    setDraft(next);
    if (!published && savable(next, nextClass)) saver.changed({ draft: next, cls: nextClass, approach: approachOf(next, choices.data ?? null, activity) });
    else saver.hold();
  };

  const publish = async () => {
    const approach = approachOf(draft, choices.data ?? null, activity);
    const missing = unfinished(draft, new Date(), approach)[0];
    if (missing) throw new Error(missing);
    if (!savable(draft, cls)) throw new Error('Give the activity a title, a class and a subject.');
    await saver.now(() => store({ draft, cls, approach }, true));
  };

  const template = async () => {
    if (!draft.title.trim()) throw new Error('Give the activity a title first, so you can find the template again.');
    await saveTemplate({ title: draft.title.trim(), kind: 'integration', form: { ...formOf(draft) } });
  };

  return {
    draft,
    change,
    lists,
    art: activity?.hero_picture ? { uri: `${API_URL}${activity.hero_picture}` } : null,
    status: published ? 'published' : 'draft',
    saved: saved.state,
    why: saved.why ?? (choices.error ? choices.error.message : null),
    actions: { publish, template, retry: () => void saver.flush(), suggest: null },
  };
}
