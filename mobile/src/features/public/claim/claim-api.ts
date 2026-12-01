/**
 * Claiming a child (/claim-child) through the API: a parent enters the code from the school's
 * Parent Claim card, sees who it is for (POST /api/v1/family/claim-codes/check/), then links
 * (…/claim/). The page draws the design's photo and example card from the API's site images; the
 * design's scanner picture stood in for a camera the page hasn't got, so real builds take the code typed.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { api, API_URL } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

type ApiPreview = { learner: string; class_level: string; school: string };
type ApiError = components['schemas']['Error'] | undefined;

/** The "Is this your child?" rows, label then value. */
export interface ClaimPreview {
  rows: readonly (readonly [string, string])[];
}

/** How the page checks a code and links: the API in real builds, the sample in sample builds. */
export interface Claimer {
  check(code: string): Promise<ClaimPreview>;
  link(code: string): Promise<void>;
}

export interface ClaimArt {
  panel: { uri: string };
  card: { uri: string };
}

export function previewFromApi(p: ApiPreview): ClaimPreview {
  return {
    rows: [['Name', p.learner], ...(p.class_level ? ([['Class', p.class_level]] as const) : []), ['School', p.school]],
  };
}

export function previewFromSample(m: { name: string; cls: string; school: string; adm: string }): ClaimPreview {
  return {
    rows: [
      ['Name', m.name],
      ['Class', m.cls],
      ['School', m.school],
      ['Admission No.', m.adm],
    ],
  };
}

/** The page's photo and example card, stored as site images. */
export function claimArtFrom(base: string = API_URL): ClaimArt {
  const image = (key: string) => ({ uri: `${base}/api/v1/site/assets/claim/${key}` });
  return { panel: image('claim-panel.jpg'), card: image('claim-card.jpg') };
}

function fail(error: ApiError, fallback: string): never {
  throw new Error(error?.detail ?? fallback);
}

/** Checks and links through the API; a link refreshes everything the parent sees. */
export function useApiClaimer(): Claimer {
  const client = useQueryClient();
  const check = useMutation({
    mutationFn: async (code: string): Promise<ClaimPreview> => {
      const { data, error } = await api.POST('/api/v1/family/claim-codes/check/', { body: { code } });
      if (error || !data) fail(error, 'We could not check that code. Please try again.');
      return previewFromApi(data);
    },
  });
  const link = useMutation({
    mutationFn: async (code: string): Promise<void> => {
      const { data, error } = await api.POST('/api/v1/family/claim-codes/claim/', { body: { code } });
      if (error || !data) fail(error, 'We could not link your child. Please try again.');
    },
    onSuccess: () => client.invalidateQueries(),
  });
  return { check: check.mutateAsync, link: link.mutateAsync };
}
