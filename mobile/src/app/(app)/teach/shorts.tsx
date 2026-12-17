import { useMemo } from 'react';

import { type ShortsDraft, ShortsCreator } from '@/features/teacher/shorts/ShortsCreator';
import { usePublishTeacherShort, useTeacherShorts } from '@/features/teacher/records-api';
import { mockData } from '@/lib/mock';
import { toast } from '@/lib/toast';

/** Shorts creator: its design on the sample moments in design builds, on the teacher's recordings in real ones. */
export default function ShortsCreatorScreen() {
  const mock = useMemo(() => mockData(), []);
  if (mock) return <ShortsCreator moments={mock.teacher.clips} onPublish={(_draft, done) => done()} />;
  return <LiveShortsCreator />;
}

function LiveShortsCreator() {
  const query = useTeacherShorts();
  const publish = usePublishTeacherShort();
  const send = ({ moment, title, upload }: ShortsDraft, done: () => void) =>
    publish.mutate(
      {
        clip_ref: moment?.id ?? '',
        title,
        subject_label: moment?.subject || 'Mathematics · S3 Algebra and Functions',
        source_label: upload ? 'Direct Vertical Upload' : (moment?.source ?? 'Recorded class'),
        moment_label: moment?.moment ?? '0:00 – 1:00',
      },
      { onSuccess: done, onError: (err) => toast(err.message) },
    );
  return (
    <ShortsCreator
      moments={query.data?.clips ?? []}
      loading={query.isPending}
      error={query.isError ? query.error.message : null}
      publishing={publish.isPending}
      onPublish={send}
    />
  );
}
