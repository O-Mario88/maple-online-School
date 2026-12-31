import createClient from 'openapi-fetch';

import { apiUrlForThisBuild } from '@/lib/api/api-url';
import { overConnection } from '@/lib/api/connection';
import { deviceForm } from '@/lib/api/device-form';
import { SessionManager } from '@/lib/auth/session';
import { tokenStore } from '@/lib/auth/token-store';
import { learnerContext, withLearnerContext } from '@/lib/learner-context';
import { mockApi, mockData } from '@/lib/mock';
import { teacherWorkspace, withTeacherWorkspace } from '@/lib/teacher-workspace';

import type { components, paths } from './schema';

/** The Go API: EXPO_PUBLIC_API_URL, with localhost pointed at the computer from a phone or emulator (lib/api/api-url). */
export const API_URL = apiUrlForThisBuild();

export type Me = components['schemas']['Me'];

type SignedOutListener = () => void;
const signedOutListeners = new Set<SignedOutListener>();

/** Lets the UI react when the server ends the session (for example, a revoked token). */
export function onSignedOut(listener: SignedOutListener): () => void {
  signedOutListeners.add(listener);
  return () => signedOutListeners.delete(listener);
}

const clientFetch = async (request: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  // A teacher's requests name the workspace chosen in the switcher (lib/teacher-workspace), and a learner's their
  // school work or own study (lib/learner-context).
  const input = request instanceof Request ? withLearnerContext(withTeacherWorkspace(request, teacherWorkspace()), learnerContext()) : request;
  // A design build's sample books open in the one reader: their reader addresses are answered from the sample.
  // It is loaded only then, so a deployment build's first page load leaves the sample reader out.
  const design = mockData();
  if (design && input instanceof Request) {
    const { sampleLibraryFetch } = await import('@/features/learner/reader/sample-api');
    const sample = await sampleLibraryFetch(design, input);
    if (sample) return sample;
  }
  const mock = mockApi();
  if (mock) return mock.shared.mockApiFetch(input, init);
  // In the phone apps a form with a file is written out here: Expo's fetch refuses a file given by its address.
  const form = input instanceof Request ? await deviceForm(input) : null;
  if (form && input instanceof Request) {
    const headers = new Headers(input.headers);
    headers.set('Content-Type', form.contentType);
    return overConnection(() => fetch(input.url, { method: input.method, headers, body: form.body, signal: input.signal }), input.signal);
  }
  return overConnection(() => fetch(input, init), input instanceof Request ? input.signal : init?.signal);
};

export const session = new SessionManager({
  baseUrl: API_URL,
  store: tokenStore,
  fetchFn: clientFetch,
  onSignedOut: () => signedOutListeners.forEach((listener) => listener()),
});

/** Typed client generated from openapi/maple.yaml. Every request is authenticated. */
export const api = createClient<paths>({
  baseUrl: API_URL,
  fetch: (request: Request) => session.fetch(request),
});
