import { useMemo, useState } from 'react';

import { Badge, Banner, Button, Card, EmptyState, ErrorText, Field, Loading, Row, Screen } from '@/components/ui';
import { PreviewScreen } from '@/features/preview/PreviewScreen';
import { type ApiTeacherShortClip, usePublishTeacherShort, useTeacherShorts } from '@/features/teacher/records-api';
import { mockData } from '@/lib/mock';
import { toast } from '@/lib/toast';

/** Inventory 39: cut a 60-second short from a recorded class, or upload one. */
export default function ShortsCreatorScreen() {
  const mock = useMemo(() => mockData(), []);
  return mock ? <SampleShortsCreator /> : <LiveShortsCreator />;
}

function SampleShortsCreator() {
  const [title, setTitle] = useState('The elimination trick');
  const [published, setPublished] = useState(false);
  const [sourceKind, setSourceKind] = useState<'recording' | 'upload'>('recording');
  return (
    <PreviewScreen title="Shorts creator" subtitle="Turn your best 60 seconds into a revision clip learners can find">
      {(m) => (
        <>
          <Card title="Moments from your recordings" subtitle="Picked by how many learners rewatched them" icon="sparkle">
            {m.teacher.clips.map((c) => (
              <Row
                key={c.id}
                icon="play"
                title={c.title}
                detail={`${c.source} · ${c.moment}`}
                onPress={() => {
                  setTitle(c.title);
                  setSourceKind('recording');
                  setPublished(false);
                }}
              />
            ))}
          </Card>
          <Card title="Your short" icon="play">
            <Field label="Title" value={title} onChangeText={setTitle} />
            <Field label="Subject" value="Mathematics · S3 Algebra and Functions" editable={false} />
            {published ? <Banner tone="good" title="Short sent for review" body="It appears in Maple Shorts once approved." /> : null}
            <Button
              label={sourceKind === 'upload' ? 'Vertical video selected (60s max)' : 'Upload a vertical video instead'}
              icon="download"
              variant="secondary"
              onPress={() => {
                setSourceKind('upload');
                toast('Vertical upload mode ready (up to 60 seconds).');
              }}
            />
            <Button
              label="Publish to Shorts"
              icon="check"
              onPress={() => {
                setPublished(true);
                toast('Short sent for a quick check. It appears in Maple Shorts once approved.');
              }}
            />
          </Card>
        </>
      )}
    </PreviewScreen>
  );
}

function LiveShortsCreator() {
  const query = useTeacherShorts();
  const publishMut = usePublishTeacherShort();
  const [title, setTitle] = useState('');
  const [pickedClip, setPickedClip] = useState<ApiTeacherShortClip | null>(null);
  const [sourceKind, setSourceKind] = useState<'recording' | 'upload'>('recording');
  const [published, setPublished] = useState(false);

  const clips = query.data?.clips ?? [];

  const publish = () => {
    const cleanTitle = title.trim() || pickedClip?.title || '';
    if (!cleanTitle) {
      toast('Add a title before publishing your short.');
      return;
    }
    publishMut.mutate(
      {
        clip_ref: pickedClip?.id ?? '',
        title: cleanTitle,
        subject_label: pickedClip?.subject || 'Mathematics · S3 Algebra and Functions',
        source_label: sourceKind === 'upload' ? 'Direct Vertical Upload' : (pickedClip?.source ?? 'Recorded class'),
        moment_label: pickedClip?.moment ?? '0:00 – 1:00',
      },
      {
        onSuccess: () => {
          setPublished(true);
          toast('Short sent for review. It appears in Maple Shorts once approved.');
        },
        onError: (err) => {
          toast(err.message);
        },
      },
    );
  };

  return (
    <Screen title="Shorts creator" subtitle="Turn your best 60 seconds into a revision clip learners can find" width="wide">
      {query.isPending ? <Loading label="Loading recorded moments" /> : null}
      {query.isError ? <ErrorText message={query.error.message} /> : null}
      <Card title="Moments from your recordings" subtitle="Picked by how many learners rewatched them" icon="sparkle">
        {!query.isPending && clips.length === 0 ? (
          <EmptyState icon="play" title="No recorded moments yet" body="After you record a live class, highlight clips appear here — or upload a vertical video below." />
        ) : null}
        {clips.map((c) => (
          <Row
            key={c.id}
            icon="play"
            title={c.title}
            detail={`${c.source} · ${c.moment}`}
            badge={pickedClip?.id === c.id ? <Badge label="Selected" tone="accent" /> : <Badge label={c.status} tone="info" />}
            onPress={() => {
              setPickedClip(c);
              setTitle(c.title);
              setSourceKind('recording');
              setPublished(false);
            }}
          />
        ))}
      </Card>
      <Card title="Your short" icon="play">
        <Field label="Title" value={title} onChangeText={setTitle} placeholder="e.g. The elimination trick" />
        <Field label="Subject" value={pickedClip?.subject || 'Mathematics · S3 Algebra and Functions'} editable={false} />
        {published ? <Banner tone="good" title="Short submitted" body="Saved to Maple Shorts moderation queue." /> : null}
        <Button
          label={sourceKind === 'upload' ? 'Vertical video selected (60s max)' : 'Upload a vertical video instead'}
          icon="download"
          variant="secondary"
          onPress={() => {
            setSourceKind('upload');
            toast('Vertical upload mode selected (up to 60 seconds).');
          }}
        />
        <Button
          label={publishMut.isPending ? 'Publishing…' : 'Publish to Shorts'}
          icon="check"
          disabled={publishMut.isPending}
          onPress={publish}
        />
      </Card>
    </Screen>
  );
}
