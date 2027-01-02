/** The tabs on Students (/teach/learners) and what is open in them, kept in the address: a link opens the right one and Back returns to it. */
import { type Href, router, useLocalSearchParams } from 'expo-router';

import { type Filters, NO_FILTERS } from './results/results-data';

export const STUDENTS_TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'assessments', label: 'Assessments' },
] as const;

export type StudentsTab = (typeof STUDENTS_TABS)[number]['key'];

/** What the Assessments tab shows: the filters, and the work that is open, '' for the list. */
export interface ResultsAt {
  readonly open: string;
  readonly filters: Filters;
  readonly onFilters: (f: Filters) => void;
  readonly onOpen: (key: string) => void;
  readonly onBack: () => void;
}

export interface StudentsAt {
  readonly tab: StudentsTab;
  readonly onTab: (tab: StudentsTab) => void;
  readonly results: ResultsAt;
}

type Params = Readonly<Record<string, string | string[] | undefined>>;

const FILTERS = Object.keys(NO_FILTERS) as (keyof Filters)[];
const one = (v: string | string[] | undefined): string => (typeof v === 'string' ? v : '');

export const filtersIn = (params: Params): Filters => ({ ...NO_FILTERS, ...Object.fromEntries(FILTERS.map((k) => [k, one(params[k])])) });

/** A filter that is off leaves the address. */
const asParams = (f: Filters) => Object.fromEntries(FILTERS.map((k) => [k, f[k] || undefined]));

export function workHref(key: string, f: Filters): Href {
  const query = [['tab', 'assessments'], ...FILTERS.map((k) => [k, f[k]]), ['work', key], ['listed', '1']];
  return `/teach/learners?${query
    .filter(([, v]) => v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&')}` as Href;
}

const SHUT = { work: undefined, listed: undefined };

export function useStudentsTabs(): StudentsAt {
  const params = useLocalSearchParams();
  const filters = filtersIn(params);
  return {
    tab: STUDENTS_TABS.find((t) => t.key === one(params.tab))?.key ?? 'overview',
    onTab: (tab) => router.setParams({ tab, ...SHUT }),
    results: {
      open: one(params.work),
      filters,
      // Another stream is the same work's results for other learners; any other filter goes back to the list.
      onFilters: (f) => router.setParams({ ...asParams(f), ...(f.group === filters.group ? SHUT : {}) }),
      // A screen of its own, so the phone's Back returns to the list as it was filtered.
      onOpen: (key) => router.push(workHref(key, filters)),
      onBack: () => {
        if (one(params.listed) && router.canGoBack()) router.back();
        else router.setParams(SHUT);
      },
    },
  };
}
