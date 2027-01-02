import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Linking } from 'react-native';

import { Button, ErrorText, Loading, Screen } from '@/components/ui';
import { KeptTabs } from '@/features/learner/lessons/kept';
import { RecordedLessons, useRecordingsAsked } from '@/features/learner/lessons/RecordedLessons';
import { type Recording, recordingsPage } from '@/features/learner/lessons/recordings';
import { useRecordings } from '@/features/learner/lessons/recordings-api';
import { LiveShorts, SampleShorts } from '@/features/learner/lessons/ShortsTab';
import { useLessonKeeper, useVideoHub } from '@/features/learner/lessons/video-api';
import type { VideoHub } from '@/features/learner/lessons/videoLessons';
import { VideoLessons } from '@/features/learner/lessons/VideoLessonsViews';
import { VideoPages, videoTabFrom } from '@/features/learner/lessons/VideoPages';
import { PRICING } from '@/lib/access/route';
import { apiLink } from '@/lib/api/api-url';
import { API_URL } from '@/lib/api/client';
import { mockData } from '@/lib/mock';
import { toast } from '@/lib/toast';
import type { MockData } from '@/mock';

/** The sample's video lessons, with its saved lists and topic quizzes. */
function sampleHub(vh: MockData['learner']['videoHub']): VideoHub {
  return { hero: vh.hero, lessons: vh.lessons, subjects: vh.subjects, levels: vh.levels, saved: { downloaded: vh.downloaded, later: vh.later }, quiz: true };
}

/** A real build: the recorded lessons of the learner's classes, from the API. */
function LiveVideoLessons({ subject }: { subject?: string }) {
  const hub = useVideoHub();
  const keep = useLessonKeeper();
  if (hub.isPending) return <Loading label="Loading video lessons" />;
  if (hub.isError) {
    return (
      <Screen title="Video lessons" width="wide" above={<VideoPages open="lessons" />}>
        <ErrorText message={hub.error.message} />
        <Button label="Try again" variant="secondary" onPress={() => void hub.refetch()} />
      </Screen>
    );
  }
  return <VideoLessons hub={{ ...hub.data, keep }} subject={subject} />;
}

/** Opens a recording where it is kept: its lesson's page, or its own address. Without a plan, the plans. */
function openRecording(r: Recording) {
  if (r.lesson !== null) router.push(`/learn/lesson?id=${r.lesson}` as Href);
  else if (r.locked) router.push(PRICING as Href);
  else if (r.url !== null) Linking.openURL(apiLink(r.url, API_URL)).catch(() => toast('Could not open this on this device.'));
}

function LiveRecorded() {
  const { asked, setAsked, sent } = useRecordingsAsked();
  const q = useRecordings(sent);
  const hero = q.data?.hero ? { uri: `${API_URL}${q.data.hero}` } : null;
  return <RecordedLessons hero={hero} asked={asked} onAsk={setAsked} page={q.data} error={q.isError ? q.error.message : undefined} onRetry={() => void q.refetch()} onOpen={openRecording} />;
}

function SampleRecorded({ hub }: { hub: MockData['learner']['videoHub'] }) {
  const { asked, setAsked } = useRecordingsAsked();
  return <RecordedLessons hero={hub.hero} asked={asked} onAsk={setAsked} page={recordingsPage(hub.recordings, asked)} onOpen={() => router.push('/learn/lesson')} />;
}

function OpenTab() {
  const mock = useMemo(() => mockData(), []);
  const { subject, tab, short } = useLocalSearchParams<{ subject?: string; tab?: string; short?: string }>();
  const open = videoTabFrom(tab);
  const asked = typeof short === 'string' ? short : undefined;
  if (open === 'shorts') return mock ? <SampleShorts key={asked} items={mock.learner.shorts} asked={asked} /> : <LiveShorts key={asked} asked={asked} />;
  if (open === 'recordings') return mock ? <SampleRecorded hub={mock.learner.videoHub} /> : <LiveRecorded />;
  const start = typeof subject === 'string' ? subject : undefined;
  if (!mock) return <LiveVideoLessons subject={start} />;
  return <VideoLessons hub={sampleHub(mock.learner.videoHub)} subject={start} />;
}

/**
 * Video Lessons, a tab each: every video lesson by subject (?subject= opens one), Maple Shorts (?short= opens one) and
 * the learner's recorded live classes. Only the open tab is drawn, so nothing plays behind it; what was chosen on each is
 * kept until the learner leaves.
 */
export default function VideoLessonsScreen() {
  return (
    <KeptTabs>
      <OpenTab />
    </KeptTabs>
  );
}
