/** Where a piece of work's results open: on Assignments, under the tab it is marked from. */
import { type Href, router, useLocalSearchParams } from 'expo-router';

export type ResultsTab = 'marking' | 'activities' | 'projects' | 'exercises';

export const workKey = (assignment: number): string => `work-${assignment}`;
export const activityKey = (activity: number | string): string => `activity-${activity}`;
export const exerciseKey = (exercise: number): string => `exercise-${exercise}`;

const KEY = /^(work|activity|exercise)-\d+$/;

/** A screen of its own, so Back returns to the marking it was opened from. */
export function openResults(tab: ResultsTab, key: string): void {
  const marking = tab === 'marking' ? `&assignmentId=${key.replace('work-', '')}` : '';
  router.push(`/teach/assignments?tab=${tab}${marking}&results=${key}&from=marking` as Href);
}

/** The results the address names, '' for none, and how they close. */
export function useResultsHere(): { readonly work: string; readonly close: () => void; readonly leave: () => void } {
  const { results, from } = useLocalSearchParams<{ results?: string; from?: string }>();
  const leave = () => router.setParams({ results: undefined, from: undefined });
  return {
    work: results && KEY.test(results) ? results : '',
    /** Back to the page that opened them; a link or a reloaded page has none, and shows the tab they are under. */
    close: () => (from && router.canGoBack() ? router.back() : leave()),
    /** Another tab was chosen. */
    leave,
  };
}
