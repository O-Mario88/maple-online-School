/**
 * Beside a subject: Continue Learning (the item of the subject the learner is furthest into, short of
 * finished, else the next recorded lesson they missed) and the subject's topics with where the learner is on
 * each. Each card shows only when it has something real to show.
 */
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Button, ProgressBar, Tap, Type } from '@/components/ui';
import { IconSize, Maple, Radii, Space } from '@/constants/maple';
import { API_URL } from '@/lib/api/client';
import { coverSource, typeLabel } from '@/lib/library/library';

import { continueFor, type LibrarySubject, minutes, strandGroups, type SubjectPage, topicStatus } from './subject-library';
import { Panel, typeIcon } from './SubjectParts';
import { StatusMark, statusLabel } from './SubjectShelves';
import { openResource, useProgress, useSubjectPage } from './subjects-api';

const TOPICS_SHOWN = 5;
/** Continue Learning's thumbnail, as the reference draws it at 1440 wide. */
const THUMB_WIDTH = 106;
const THUMB_HEIGHT = 70;

export function SubjectSide({ subject }: { subject: LibrarySubject }) {
  const page = useSubjectPage(subject.key);
  const progress = useProgress();
  if (!page.data) return null;
  return (
    <View style={st.stack}>
      <ContinueCard page={page.data} progress={progress} />
      <TopicsCard page={page.data} />
    </View>
  );
}

function ContinueCard({ page, progress }: { page: SubjectPage; progress: ReadonlyMap<string, number> }) {
  const next = continueFor(page, progress);
  if (!next) return null;
  if (next.kind === 'lesson') {
    const l = next.lesson;
    return (
      <Panel title="Continue Learning" icon="play" band>
        <View style={st.item}>
          <View style={st.thumbBlank}>
            <Icon name="play" size={IconSize.section} color={Maple.blue} />
          </View>
          <View style={st.grow}>
            <Type role="label" lines={2}>
              {l.title}
            </Type>
            <Type role="meta">{['Video Lesson', minutes(l.seconds)].filter(Boolean).join(' · ')}</Type>
          </View>
        </View>
        <Button label="Start Lesson" icon="play" block onPress={() => openResource({ kind: 'lesson', id: l.id })} />
      </Panel>
    );
  }
  const r = next.resource;
  const cover = coverSource(r.cover, API_URL);
  return (
    <Panel title="Continue Learning" icon="play" band>
      <View style={st.item}>
        {cover ? (
          <Image decorative source={cover} style={st.thumb} contentFit="cover" />
        ) : (
          <View style={st.thumbBlank}>
            <Icon name={typeIcon(r.content_type)} size={IconSize.section} color={Maple.blue} />
          </View>
        )}
        <View style={st.grow}>
          <Type role="label" lines={2}>
            {r.title}
          </Type>
          <Type role="meta">{[typeLabel(r.content_type), r.topic_name].filter(Boolean).join(' · ')}</Type>
        </View>
      </View>
      <ProgressBar label={`${Math.round(next.percent)}% done`} value={next.percent / 100} />
      <Button label={r.content_type === 'video' ? 'Resume Lesson' : 'Resume Reading'} icon={r.content_type === 'video' ? 'play' : 'book'} block onPress={() => openResource({ kind: 'item', id: r.id })} />
    </Panel>
  );
}

function TopicsCard({ page }: { page: SubjectPage }) {
  if (page.topics.length === 0) return null;
  const all = <Button label="View All" variant="tertiary" size="compact" icon="arrowRight" onPress={() => router.setParams({ tab: 'topics', topic: undefined })} />;
  return (
    <Panel title="Subject Topics" icon="layers" action={all}>
      {strandGroups(page.topics).flatMap((group) => group.topics).slice(0, TOPICS_SHOWN).map(({ topic: t, number }, i) => {
        const status = topicStatus(page, t.id);
        return (
          <Tap key={t.id} role="link" hint={statusLabel(status)} onPress={() => router.setParams({ tab: 'topics', topic: String(t.id) })} style={[st.topic, i > 0 && st.divided, status === 'done' && st.topicDone]} hoverStyle={st.hover}>
            <View style={[st.number, status === 'done' && st.numberDone]}>
              <Type role="label">{String(number)}</Type>
            </View>
            <View style={st.grow}>
              <Type role="body" lines={2}>
                {t.name}
              </Type>
              {t.strand ? <Type role="meta">{t.strand}</Type> : null}
            </View>
            <StatusMark status={status} />
          </Tap>
        );
      })}
      {page.topics.length > TOPICS_SHOWN ? (
        <View style={st.more}>
          <Icon name="list" size={IconSize.inline} color={Maple.secondary} />
          <Type role="meta">{`${page.topics.length - TOPICS_SHOWN} more in the Topic Explorer`}</Type>
        </View>
      ) : null}
    </Panel>
  );
}

const st = StyleSheet.create({
  stack: { gap: Space.md },
  grow: { flex: 1, minWidth: 0, gap: Space.xxs },
  item: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  thumb: { width: THUMB_WIDTH, height: THUMB_HEIGHT, borderRadius: Radii.control },
  thumbBlank: { width: THUMB_WIDTH, height: THUMB_HEIGHT, borderRadius: Radii.control, backgroundColor: Maple.blueSoft, alignItems: 'center', justifyContent: 'center' },
  topic: { flexDirection: 'row', alignItems: 'center', gap: Space.md, paddingVertical: Space.xs, paddingHorizontal: Space.xs, borderRadius: Radii.control },
  topicDone: { backgroundColor: Maple.successSoft },
  divided: { borderTopWidth: 1, borderTopColor: Maple.border },
  number: { width: Space.xl, height: Space.xl, borderRadius: Radii.control, backgroundColor: Maple.blueSoft, alignItems: 'center', justifyContent: 'center' },
  numberDone: { backgroundColor: Maple.white },
  hover: { backgroundColor: Maple.blueSoft },
  more: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
});
