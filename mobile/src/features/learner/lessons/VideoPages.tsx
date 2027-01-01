/** Video Lessons' three tabs (Edwin, 1 Jan 2027): the lessons, Maple Shorts and the learner's recorded live classes. */
import { router } from 'expo-router';

import { type SectionTab, SectionTabs } from '@/features/learner/frame/SectionTabs';
import { useOptionalPortal } from '@/lib/portal-context';

export type VideoTab = 'lessons' | 'shorts' | 'recordings';

const TABS: readonly (SectionTab & { key: VideoTab })[] = [
  { key: 'lessons', label: 'Video Lessons', icon: 'play' },
  { key: 'shorts', label: 'Shorts', icon: 'sparkle' },
  { key: 'recordings', label: 'Recorded Live Lessons', icon: 'live' },
];

/** The tab an address opens (/learn/lessons?tab=shorts), or the lessons. */
export const videoTabFrom = (param: unknown): VideoTab => TABS.find((t) => t.key === param)?.key ?? 'lessons';

export function VideoPages({ open }: { open: VideoTab }) {
  if (useOptionalPortal() !== 'learner') return null;
  // A link's own subject or Short belongs to the tab it opened.
  return <SectionTabs name="Video Lessons pages" tabs={TABS} open={open} onOpen={(t) => router.setParams({ tab: t.key, subject: undefined, short: undefined })} />;
}
