import { useQuery } from '@tanstack/react-query';

import { API_URL, session } from '@/lib/api/client';
import { saveFile } from '@/lib/files/save-file';

import type { ApiParentAcademicsResponse } from './academics-data';

const BASE = '/api/v1/family/academics/';

export function useParentAcademics(childId?: string, term?: string) {
  return useQuery<ApiParentAcademicsResponse>({
    queryKey: ['family', 'academics', childId ?? '', term ?? ''],
    queryFn: async () => {
      const qs = new URLSearchParams();
      if (childId) qs.set('child_id', childId);
      if (term) qs.set('term', term);
      const query = qs.toString();
      const res = await session.fetch(
        new Request(`${API_URL}${BASE}${query ? `?${query}` : ''}`, {
          headers: { Accept: 'application/json' },
        }),
      );
      if (!res.ok) {
        let msg = `Could not load academics (${res.status})`;
        try {
          const err = (await res.json()) as { detail?: string };
          if (err?.detail) msg = err.detail;
        } catch {
          // ignore
        }
        throw new Error(msg);
      }
      return (await res.json()) as ApiParentAcademicsResponse;
    },
  });
}

/** Keeps the school's published report card on the device, as a PDF. */
export async function downloadReportCardFile(file: string, title: string): Promise<void> {
  const res = await session.fetch(new Request(`${API_URL}${file}`));
  if (!res.ok) throw new Error(`Could not download ${title} (${res.status})`);
  const name = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`;
  const problem = await saveFile(name, await res.arrayBuffer(), 'application/pdf');
  if (problem) throw new Error(problem);
}
