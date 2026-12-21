/**
 * How Maple is used, minute by minute: while a signed-in person has the app open and in front it reports which part
 * of Maple they are in (reading, video, live, practice, squads, or anywhere else), never the page's address. The API
 * keeps one row a person a day, and Maple Command's Engagement page counts people from it. Design builds report nothing.
 */
import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';

import { api } from '@/lib/api/client';
import type { paths } from '@/lib/api/schema';
import { useAuth } from '@/lib/auth/auth-context';

export const ACTIVE_EVERY_MS = 60_000;

type Area = NonNullable<paths['/api/v1/activity/']['put']['requestBody']>['content']['application/json']['area'];

/** The pages whose minutes are learning or teaching. A shelf or a list to choose from isn't one. */
const AREAS: readonly (readonly [RegExp, Area])[] = [
  [/^\/learn\/library\/[^/]+/, 'reading'],
  [/^\/learn\/(lesson|shorts)$/, 'video'],
  [/^\/shorts$/, 'video'],
  [/^\/(classroom\/|learn\/live-room$|teach\/host$|teach\/live-host)/, 'live'],
  [/^\/learn\/(paper$|assignments\/)/, 'practice'],
  [/^\/past-papers\//, 'practice'],
  [/^\/learn\/squads\//, 'squads'],
];

export const areaOf = (path: string): Area => AREAS.find(([page]) => page.test(path))?.[1] ?? '';

const platform = Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web';

/** Minutes since the last report kept that couldn't reach Maple, sent with the next one that does. */
let missed = 0;

/** Best effort: a minute that can't be reported is only counted as missed. */
async function report(path: string) {
  const before = missed;
  try {
    await api.PUT('/api/v1/activity/', { body: { area: areaOf(path), platform, ...(before && { missed: before }) } });
    missed -= before;
  } catch {
    missed += 1;
  }
}

/** Reports the page being looked at once a minute while someone is signed in; live is false in design builds. */
export function useReportActivity(path: string, live: boolean) {
  const { status } = useAuth();
  const reports = live && status === 'signedIn';
  const at = useRef(path);
  useEffect(() => {
    at.current = path;
  }, [path]);

  useEffect(() => {
    if (!reports) return;
    let timer: ReturnType<typeof setInterval> | null = null;
    let last = 0;
    const tick = () => {
      last = Date.now();
      void report(at.current);
    };
    const start = () => {
      if (timer) return;
      // Coming back within the same minute starts no new one.
      if (Date.now() - last >= ACTIVE_EVERY_MS) tick();
      timer = setInterval(tick, ACTIVE_EVERY_MS);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    if (AppState.currentState === 'active') start();
    const sub = AppState.addEventListener('change', (state) => (state === 'active' ? start() : stop()));
    return () => {
      stop();
      sub.remove();
    };
  }, [reports]);
}
