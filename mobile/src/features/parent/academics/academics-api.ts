import { useQuery } from '@tanstack/react-query';
import { Platform } from 'react-native';

import { API_URL, session } from '@/lib/api/client';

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

export async function downloadReportCardFile(reportId: number, fallbackTitle: string): Promise<string> {
  const res = await session.fetch(new Request(`${API_URL}${BASE}report-cards/${reportId}/download/`));
  if (!res.ok) {
    throw new Error(`Could not download ${fallbackTitle} (${res.status})`);
  }
  const text = await res.text();
  if (Platform.OS === 'web' && typeof document !== 'undefined' && typeof URL !== 'undefined') {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fallbackTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
  return text;
}
