import { useMemo, useState } from 'react';

import { Badge, Banner, Button, Card, ErrorText, Field, Loading, Row, Screen } from '@/components/ui';
import { PreviewScreen } from '@/features/preview/PreviewScreen';
import { postTeacherAction, useTeacherWorkspace } from '@/features/teacher/workspace/teacher-workspace-api';
import { mockData } from '@/lib/mock';
import { toast } from '@/lib/toast';

interface ClipItem {
  id: string;
  title: string;
  source: string;
  moment: string;
}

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
  const query = useTeacherWorkspace('shorts');
  const [title, setTitle] = useState('The elimination trick');
  const [pickedClip, setPickedClip] = useState<ClipItem | null>(null);
  const [sourceKind, setSourceKind] = useState<'recording' | 'upload'>('recording');
  const [submitting, setSubmitting] = useState(false);
  const [published, setPublished] = useState(false);

  const clips = useMemo<ClipItem[]>(() => {
    const raw = (query.data?.section as { clips?: ClipItem[] } | undefined)?.clips;
    if (Array.isArray(raw) && raw.length > 0) return raw;
    return (query.data?.live_records ?? []).map((r) => ({
      id: String(r.clip_ref ?? r.id ?? ''),
      title: String(r.title ?? ''),
      source: String(r.source_label ?? ''),
      moment: String(r.moment_label ?? ''),
    }));
  }, [query.data]);

  const publish = async () => {
    if (!title.trim()) {
      toast('Add a title before publishing your short.');
      return;
    }
    setSubmitting(true);
    try {
      await postTeacherAction('/api/v1/teacher/workspace/shorts/publish/', {
        clip_ref: pickedClip?.id ?? '',
        title: title.trim(),
        subject_label: 'Mathematics · S3 Algebra and Functions',
        source_label: sourceKind === 'upload' ? 'Direct Vertical Upload' : (pickedClip?.source ?? 'Recorded class'),
        moment_label: pickedClip?.moment ?? '0:00 – 1:00',
      });
      setPublished(true);
      void query.refetch();
      toast('Short sent for review. It appears in Maple Shorts once approved.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not publish short.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen title="Shorts creator" subtitle="Turn your best 60 seconds into a revision clip learners can find">
      {query.isPending ? <Loading label="Loading recorded moments" /> : null}
      {query.isError ? <ErrorText message={query.error.message} /> : null}
      <Card title="Moments from your recordings" subtitle="Picked by how many learners rewatched them" icon="sparkle">
        {clips.map((c) => (
          <Row
            key={c.id}
            icon="play"
            title={c.title}
            detail={`${c.source} · ${c.moment}`}
            badge={pickedClip?.id === c.id ? <Badge label="Selected" tone="accent" /> : undefined}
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
        <Field label="Title" value={title} onChangeText={setTitle} />
        <Field label="Subject" value="Mathematics · S3 Algebra and Functions" editable={false} />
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
        <Button label={submitting ? 'Publishing…' : 'Publish to Shorts'} icon="check" disabled={submitting} onPress={() => void publish()} />
      </Card>
    </Screen>
  );
}
