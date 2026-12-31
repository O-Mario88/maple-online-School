/**
 * What a learner who has a school is working on: their school work, or their own study. The switcher sets it; every
 * learner API request then names it in the X-Maple-School header, and the Go API answers for that one
 * (api/internal/learnerscope). With none chosen the API answers for both together.
 */
import type { Query, QueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

import { WORKSPACE_HEADER } from '@/lib/teacher-workspace';

export type LearnerContext = 'school' | 'personal';

const LEARNER_PATH = '/api/v1/learner/';
const WORKSPACES_PATH = '/api/v1/learner/workspaces/';

// Kept outside React, like the teacher's workspace, so it lasts for the session.
let current: LearnerContext | null = null;
const listeners = new Set<() => void>();

export const learnerContext = (): LearnerContext | null => current;

export function setLearnerContext(context: LearnerContext | null): void {
  if (context === current) return;
  current = context;
  listeners.forEach((heard) => heard());
}

/** Hears each change (use with useSyncExternalStore); returns how to stop. */
export function subscribeLearnerContext(heard: () => void): () => void {
  listeners.add(heard);
  return () => {
    listeners.delete(heard);
  };
}

/** The learner's choice, redrawing whoever reads it when they open the other one. */
export function useLearnerContext(): LearnerContext | null {
  return useSyncExternalStore(subscribeLearnerContext, learnerContext, learnerContext);
}

/** The request with the learner's choice named on it, when it is a learner API request and one is chosen. */
export function withLearnerContext(request: Request, context: LearnerContext | null): Request {
  if (!context) return request;
  const path = new URL(request.url).pathname;
  if (!path.startsWith(LEARNER_PATH) || path === WORKSPACES_PATH) return request;
  const headers = new Headers(request.headers);
  headers.set(WORKSPACE_HEADER, context);
  return new Request(request, { headers });
}

const belongsToContext = (q: Query) => q.queryKey[0] !== 'me' && !(q.queryKey[0] === 'learner' && q.queryKey[1] === 'workspaces');

/** Opens school work or own study and has every page load again for it, dropping what was shown for the other. */
export async function openLearnerContext(client: QueryClient, context: LearnerContext | null): Promise<void> {
  setLearnerContext(context);
  await client.cancelQueries({ predicate: belongsToContext });
  await client.resetQueries({ predicate: belongsToContext });
}
