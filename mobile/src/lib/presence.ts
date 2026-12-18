/**
 * Online now on a teacher's page (Edwin, 18 Dec 2026): only while the teacher has Maple open. A signed-in
 * teacher's app reports every 30 seconds while it is open and in front, and says it is leaving when it goes to the
 * background (or the teacher signs out, in auth-context). The API counts a teacher online while their last report
 * is under 75 seconds old, so closing a browser tab shows them offline within about a minute.
 */
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { api } from '@/lib/api/client';
import { useAuth, useMe } from '@/lib/auth/auth-context';

export const REPORT_EVERY_MS = 30_000;

/** Whose presence the app reports: only teachers show as online. */
const REPORTS: ReadonlySet<string> = new Set(['teacher']);

function report() {
  void api.PUT('/api/v1/presence/').catch(() => undefined);
}

/** Leaving, best effort: a report that never comes still ends in offline. */
export function leavePresence() {
  return api.DELETE('/api/v1/presence/').catch(() => undefined);
}

/** Reports while a signed-in teacher has the app open and in front; live is false in design builds. */
export function useReportPresence(live: boolean) {
  const { status } = useAuth();
  const me = useMe();
  const reports = live && status === 'signedIn' && REPORTS.has(me.data?.role ?? '');

  useEffect(() => {
    if (!reports) return;
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (timer) return;
      report();
      timer = setInterval(report, REPORT_EVERY_MS);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    if (AppState.currentState === 'active') start();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        start();
        return;
      }
      if (timer) {
        stop();
        void leavePresence();
      }
    });
    return () => {
      stop();
      sub.remove();
    };
  }, [reports]);
}

/** Whether the teacher behind a page has Maple open, asked again every 30 seconds; initial is the page's answer. */
export function useTeacherOnline(handle: string, initial: boolean, live: boolean): boolean {
  const q = useQuery({
    queryKey: ['storefront', handle, 'presence'],
    enabled: live,
    refetchInterval: REPORT_EVERY_MS,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/storefronts/{handle}/presence/', { params: { path: { handle } } });
      if (error || !data) throw new Error('Could not check whether the teacher is online.');
      return data.online;
    },
  });
  return q.data ?? initial;
}
