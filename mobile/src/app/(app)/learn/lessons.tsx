import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { Button, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import { useLessonKeeper, useVideoHub } from '@/features/learner/lessons/video-api';
import type { VideoHub } from '@/features/learner/lessons/videoLessons';
import { VideoLessonsDesk, VideoLessonsPhone } from '@/features/learner/lessons/VideoLessonsViews';
import { mockData } from '@/lib/mock';
import type { MockData } from '@/mock';

/** The sample's video lessons, with its saved lists and topic quizzes. */
function sampleHub(vh: MockData['learner']['videoHub']): VideoHub {
  return { hero: vh.hero, lessons: vh.lessons, subjects: vh.subjects, levels: vh.levels, saved: { downloaded: vh.downloaded, later: vh.later }, quiz: true };
}

/** A real build: the recorded lessons of the learner's classes, from the API. */
function LiveVideoLessons({ subject }: { subject?: string }) {
  const { wide } = useShell();
  const hub = useVideoHub();
  const keep = useLessonKeeper();
  if (hub.isPending) return <Loading label="Loading video lessons" />;
  if (hub.isError) {
    return (
      <Screen title="Video lessons">
        <ErrorText message={hub.error.message} />
        <Button label="Try again" variant="secondary" onPress={() => void hub.refetch()} />
      </Screen>
    );
  }
  const live = { ...hub.data, keep };
  return wide ? <VideoLessonsDesk hub={live} subject={subject} /> : <VideoLessonsPhone hub={live} subject={subject} />;
}

/** Video Lessons: every video lesson by subject, with what to continue, progress and the topic's learning path. ?subject= opens a subject. */
export default function VideoLessonsScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  const { subject } = useLocalSearchParams<{ subject?: string }>();
  const start = typeof subject === 'string' ? subject : undefined;
  if (!mock) return <LiveVideoLessons subject={start} />;
  const hub = sampleHub(mock.learner.videoHub);
  return wide ? <VideoLessonsDesk hub={hub} subject={start} /> : <VideoLessonsPhone hub={hub} subject={start} />;
}
