import { countOf } from '@/lib/plural';

/** "2 videos · 1 book": the recorded lessons a learner finished and the books they opened. */
export const studyDone = (e: { videos_watched: number; books_opened: number }): string =>
  `${countOf(e.videos_watched, 'video')} · ${countOf(e.books_opened, 'book')}`;

/** The days they studied. It says beside itself that it is no part of mastery. */
export const studyDays = (e: { active_study_days: number }): string => `${countOf(e.active_study_days, 'active day')} · Separate from mastery`;
