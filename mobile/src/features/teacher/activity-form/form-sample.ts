/**
 * The activity form's sample for the design build: "Starting a School Business" as its teacher left it, with what is
 * typed kept for the visit. Nothing here is read by a real build.
 */
import { useMemo, useState } from 'react';

import type { mock } from '@/mock';

import type { Draft, FormSource } from './form-page';

type Sample = typeof mock.teacher.activityForm;

export function useSampleForm(sample: Sample): FormSource {
  const [draft, setDraft] = useState<Draft>(sample.draft);
  const [status, setStatus] = useState<FormSource['status']>('draft');
  return useMemo(
    () => ({
      draft,
      change: (patch) => setDraft((d) => ({ ...d, ...patch })),
      lists: sample.lists,
      art: sample.art,
      status,
      saved: 'saved',
      actions: {
        publish: async () => setStatus('published'),
        template: async () => undefined,
        retry: () => undefined,
        suggest: async (what) => sample.suggestions[what],
      },
    }),
    [draft, sample, status],
  );
}
