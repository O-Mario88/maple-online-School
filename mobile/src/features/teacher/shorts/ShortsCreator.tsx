import { useState } from 'react';

import { Banner, Button, Card, EmptyState, ErrorText, Field, Loading, Row, Screen } from '@/components/ui';
import { toast } from '@/lib/toast';

/** One recorded moment the teacher can cut a short from. */
export interface ShortsMoment {
  id: string;
  title: string;
  source: string;
  moment: string;
  subject?: string;
}

/** What the page publishes: the picked moment (if any), its title and where the video comes from. */
export interface ShortsDraft {
  moment: ShortsMoment | null;
  title: string;
  upload: boolean;
}

const SUBJECT = 'Mathematics · S3 Algebra and Functions';

/**
 * The Shorts creator's design: the moments learners rewatched most, and the short being made from one. Design
 * builds draw it on the sample moments; real builds on the teacher's recordings, publishing through the API.
 */
export function ShortsCreator({
  moments,
  loading = false,
  error = null,
  publishing = false,
  onPublish,
}: {
  moments: readonly ShortsMoment[];
  loading?: boolean;
  error?: string | null;
  publishing?: boolean;
  /** Sends the short; calls done once it is accepted. */
  onPublish: (draft: ShortsDraft, done: () => void) => void;
}) {
  const [picked, setPicked] = useState<ShortsMoment | null>(null);
  // null until the teacher types or picks a moment: the title is then the moment's own.
  const [title, setTitle] = useState<string | null>(null);
  const [upload, setUpload] = useState(false);
  const [published, setPublished] = useState(false);
  // Until one is picked, the short starts from the most rewatched moment.
  const moment = picked ?? moments[0] ?? null;
  const shownTitle = title ?? moment?.title ?? '';

  const publish = () => {
    if (!shownTitle.trim()) {
      toast('Add a title before publishing your short.');
      return;
    }
    onPublish({ moment: upload ? null : moment, title: shownTitle.trim(), upload }, () => {
      setPublished(true);
      toast('Short sent for a quick check. It appears in Maple Shorts once approved.');
    });
  };

  return (
    <Screen title="Shorts creator" subtitle="Turn your best 60 seconds into a revision clip learners can find" width="wide">
      {loading ? <Loading label="Loading recorded moments" /> : null}
      {error ? <ErrorText message={error} /> : null}
      <Card title="Moments from your recordings" subtitle="Picked by how many learners rewatched them" icon="sparkle">
        {!loading && moments.length === 0 ? (
          <EmptyState icon="play" title="No recorded moments yet" body="After you record a live class, its most rewatched moments appear here. You can also upload a vertical video below." />
        ) : null}
        {moments.map((m) => (
          <Row
            key={m.id}
            icon="play"
            title={m.title}
            detail={`${m.source} · ${m.moment}`}
            onPress={() => {
              setPicked(m);
              setTitle(m.title);
              setUpload(false);
              setPublished(false);
            }}
          />
        ))}
      </Card>
      <Card title="Your short" icon="play">
        <Field label="Title" value={shownTitle} onChangeText={setTitle} />
        <Field label="Subject" value={moment?.subject || SUBJECT} editable={false} />
        {published ? <Banner tone="good" title="Short sent for review" body="It appears in Maple Shorts once approved." /> : null}
        <Button
          label={upload ? 'Vertical video selected (60s max)' : 'Upload a vertical video instead'}
          icon="download"
          variant="secondary"
          onPress={() => {
            setUpload(true);
            toast('Vertical upload mode ready (up to 60 seconds).');
          }}
        />
        <Button label={publishing ? 'Publishing…' : 'Publish to Shorts'} icon="check" disabled={publishing} onPress={publish} />
      </Card>
    </Screen>
  );
}
