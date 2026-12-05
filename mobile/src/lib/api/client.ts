import createClient from 'openapi-fetch';

import { apiUrlForThisBuild } from '@/lib/api/api-url';
import { SessionManager } from '@/lib/auth/session';
import { tokenStore } from '@/lib/auth/token-store';
import { sampleLibraryFetch } from '@/features/learner/reader/sample-api';
import { mockApi, mockData } from '@/lib/mock';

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

const clientFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  // A design build's sample books open in the one reader: their reader addresses are answered from the sample.
  const design = mockData();
  const sample = design && input instanceof Request ? await sampleLibraryFetch(design, input) : null;
  if (sample) return sample;
  const mock = mockApi();
  if (mock) return mock.shared.mockApiFetch(input, init);
  return fetch(input, init);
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
