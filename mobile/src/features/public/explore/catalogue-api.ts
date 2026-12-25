/**
 * Explore from the API (GET /api/v1/catalogue/): Maple's catalogue drawn with the design's cards and
 * sidebar. The sidebar's words are the design's; its figures are counted from the catalogue itself, with what Maple
 * had before its records began brought forward (D-14).
 * The design database seeds the catalogue from the sample page, so a local real build looks like it.
 */
import { useQuery } from '@tanstack/react-query';

import { api, API_URL } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { type CatalogueKind, facetCounts } from '@/lib/catalogue';
import type { CatalogueEntry } from '@/mock/public';

type Item = components['schemas']['CatalogueItem'];

/** The design's sidebar words; real builds count each option from the catalogue. */
const KIND_LABELS: readonly { value: CatalogueKind; label: string }[] = [
  { value: 'course', label: 'Subjects' },
  { value: 'live', label: 'Live Classes' },
  { value: 'paper', label: 'Past Papers' },
  { value: 'bootcamp', label: 'Exam Bootcamps' },
  { value: 'short', label: 'Short Lessons' },
];
export const BOARD_LABELS: Readonly<Record<string, string>> = {
  UNEB: 'UNEB (Uganda)',
  KCSE: 'KCSE (Kenya)',
  WAEC: 'WAEC (West Africa)',
  IGCSE: 'IGCSE (Cambridge)',
  IB: 'IB (International)',
  'Common Core': 'Common Core (USA)',
  Cambridge: 'Cambridge A Level',
  Any: 'All curricula',
};
const LEVEL_LABELS: Readonly<Record<string, string>> = {
  Primary: 'Primary (P4–P7)',
  'Lower secondary': 'Lower Secondary (S1–S3)',
  'Upper secondary': 'Upper Secondary (S4–S6)',
  'A level': 'A Level / High School',
};
const PER_PAGE = 24;

export interface FacetOption {
  value: string;
  label: string;
  count?: number;
}

export interface CatalogueFacets {
  total: number;
  perPage: number;
  kinds: readonly FacetOption[];
  boards: readonly FacetOption[];
  levels: readonly FacetOption[];
}

/** The kinds the public Explore design has cards for; practice sets are for signed-in learners' Explore. */
const isPublicKind = (i: Item): i is Item & { kind: CatalogueKind } => i.kind !== 'practice';

/** The API's catalogue as the design's cards. */
export function entriesFromApi(items: readonly Item[], base: string = API_URL): CatalogueEntry[] {
  const image = (url: string | null) => (url ? { uri: `${base}${url}` } : undefined);
  return items.filter(isPublicKind).map((i) => {
    const photo = image(i.photo_url);
    const face = image(i.teacher_photo_url);
    const entry: CatalogueEntry = {
      id: i.slug,
      kind: i.kind,
      title: i.title,
      board: i.board,
      country: i.country,
      level: i.level,
      subject: i.subject,
      teacher: i.teacher,
      rating: i.rating,
      reviews: i.reviews,
      priceUGX: i.price_ugx,
      popularity: i.popularity,
      meta: i.meta,
      tint: i.tint,
      badge: '',
      hours: '',
      icon: 'book',
      hasPage: i.has_page,
    };
    return { ...entry, ...(photo ? { photo } : {}), ...(face ? { face } : {}), ...(i.was_ugx != null ? { wasUGX: i.was_ugx } : {}) };
  });
}

/** The values items have, leaving out blanks (an item with no level, say). */
const present = (counts: Record<string, number>): string[] => Object.keys(counts).filter((v) => v !== '');

/** For each kind, how many items Maple had before its records began. */
export type BroughtForward = Readonly<Record<string, number>>;

/** The catalogue as the API gives it: what it lists, and what it had before its records began. */
export interface Catalogue {
  items: readonly CatalogueEntry[];
  broughtForward: BroughtForward;
}

/** The sidebar for a catalogue: the design's words, with each figure counted from the items and what was brought forward. */
export function facetsFor(items: readonly CatalogueEntry[], broughtForward: BroughtForward = {}): CatalogueFacets {
  const kinds = facetCounts(items, 'kind');
  const before = (kind: string) => broughtForward[kind] ?? 0;
  return {
    total: items.length + KIND_LABELS.reduce((sum, k) => sum + before(k.value), 0),
    perPage: PER_PAGE,
    kinds: KIND_LABELS.map((k) => ({ ...k, count: (kinds[k.value] ?? 0) + before(k.value) })),
    boards: present(facetCounts(items, 'board')).map((b) => ({ value: b, label: BOARD_LABELS[b] ?? b })),
    levels: present(facetCounts(items, 'level')).map((l) => ({ value: l, label: LEVEL_LABELS[l] ?? l })),
  };
}

const NOTHING: Catalogue = { items: [], broughtForward: {} };

/** The catalogue; undefined while it loads, empty if it can't be read. */
export function useCatalogue(enabled = true): Catalogue | undefined {
  const query = useQuery({
    enabled,
    queryKey: ['catalogue'],
    queryFn: async (): Promise<Catalogue> => {
      const { data, error } = await api.GET('/api/v1/catalogue/');
      if (error || !data) throw new Error('Could not load the catalogue.');
      return { items: entriesFromApi(data.results), broughtForward: data.brought_forward ?? {} };
    },
    staleTime: 60_000,
    retry: 1,
  });
  if (query.isError) return NOTHING;
  return query.data;
}
