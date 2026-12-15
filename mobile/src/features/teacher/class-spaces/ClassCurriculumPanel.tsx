/**
 * Live Uganda NCDC syllabus & topic browser embedded inside Teacher Classes -> Curriculum tab.
 * Lets teachers inspect official P4–S6 topics and jump directly into Schemes of Work, Activities
 * of Integration, Practice Exercises, or Curriculum Library publishing.
 */
import { type Href, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, Button, Chip, ChipRow, Loading, Type } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import { useTopics } from '@/features/command/alignment/alignment-api';
import { Panel } from '@/features/learner/home/DashboardKit';
import { useProgramme } from '@/lib/curriculum/queries';

export function ClassCurriculumPanel({ country = 'UG' }: { country?: string }) {
  const programme = useProgramme(country);
  const levels = useMemo(
    () => programme.data?.tracks.flatMap((t) => t.levels) ?? [],
    [programme.data],
  );
  const allClasses = useMemo(() => levels.flatMap((l) => l.classes), [levels]);

  const [classId, setClassId] = useState<number | null>(null);
  const [subjectId, setSubjectId] = useState<number | null>(null);

  const activeClass = useMemo(
    () => allClasses.find((c) => c.id === classId) ?? allClasses.find((c) => c.name === 'S1') ?? allClasses[0] ?? null,
    [allClasses, classId],
  );
  const activeSubject = useMemo(
    () =>
      activeClass?.subjects.find((s) => s.id === subjectId) ??
      activeClass?.subjects.find((s) => s.name.toLowerCase().includes('biology')) ??
      activeClass?.subjects[0] ??
      null,
    [activeClass, subjectId],
  );

  const topics = useTopics(activeClass?.id ?? null, activeSubject?.id ?? null);
  const topicList = topics.data ?? [];

  return (
    <Panel style={styles.panel}>
      <View style={styles.headRow}>
        <View style={styles.headTitle}>
          <Icon name="map" size={16} color={Maple.blue} />
          <View style={styles.flexOne}>
            <Type role="cardTitle">Uganda NCDC Syllabus Topics (P4–S6)</Type>
            <Type role="meta">
              Explore live official topics for your classes and launch aligned Schemes, Activities or Exercises.
            </Type>
          </View>
        </View>
        <View style={styles.actions}>
          <Button
            label="Scheme of Work"
            icon="clipboard"
            variant="secondary"
            compact
            onPress={() => router.push('/curriculum' as Href)}
          />
          <Button
            label="New Activity"
            icon="bulb"
            compact
            onPress={() => router.push('/teach/assignments/new?type=integration' as Href)}
          />
        </View>
      </View>

      {programme.isPending ? <Loading label="Loading Uganda NCDC curriculum" /> : null}

      {allClasses.length > 0 ? (
        <View style={styles.group}>
          <Type role="meta">Class Level</Type>
          <ChipRow>
            {allClasses.map((c) => (
              <Chip
                key={c.id}
                label={c.name}
                selected={activeClass?.id === c.id}
                onPress={() => {
                  setClassId(c.id);
                  setSubjectId(null);
                }}
              />
            ))}
          </ChipRow>
        </View>
      ) : null}

      {activeClass ? (
        <View style={styles.group}>
          <Type role="meta">{`Subjects in ${activeClass.name}`}</Type>
          <ChipRow>
            {activeClass.subjects.map((s) => (
              <Chip
                key={s.id}
                label={s.name}
                selected={activeSubject?.id === s.id}
                onPress={() => setSubjectId(s.id)}
              />
            ))}
          </ChipRow>
        </View>
      ) : null}

      {activeClass && activeSubject ? (
        <View style={styles.topicsWrap}>
          <View style={styles.topicsHead}>
            <Type role="label">{`${activeClass.name} · ${activeSubject.name}`}</Type>
            <Badge
              label={`${topicList.length} official topic${topicList.length === 1 ? '' : 's'}`}
              tone={topicList.length > 0 ? 'good' : 'neutral'}
            />
          </View>
          {topics.isPending ? <Loading label="Loading syllabus topics" /> : null}
          {!topics.isPending && topicList.length === 0 ? (
            <Type role="meta">
              No official topics imported for this class and subject yet. You can still plan supplementary topics in Schemes of Work.
            </Type>
          ) : null}
          {topicList.length > 0 ? (
            <View style={styles.topicList}>
              {topicList.slice(0, 12).map((t, idx) => (
                <View key={t.id} style={styles.topicRow}>
                  <View style={styles.topicNum}>
                    <Type role="meta">{String(idx + 1)}</Type>
                  </View>
                  <View style={styles.flexOne}>
                    <Type role="label">{t.name}</Type>
                  </View>
                </View>
              ))}
              {topicList.length > 12 ? (
                <Type role="meta">{`+${topicList.length - 12} more topics in the full Curriculum view.`}</Type>
              ) : null}
            </View>
          ) : null}

          <View style={styles.quickBar}>
            <Button
              label="Write Exercise"
              icon="edit"
              variant="secondary"
              compact
              onPress={() => router.push('/teach/assignments/new?type=exercise' as Href)}
            />
            <Button
              label="New Project Brief"
              icon="target"
              variant="secondary"
              compact
              onPress={() => router.push('/teach/assignments/new?type=project' as Href)}
            />
            <Button
              label="Add Library Resource"
              icon="library"
              variant="secondary"
              compact
              onPress={() => router.push('/learn/library' as Href)}
            />
          </View>
        </View>
      ) : null}
    </Panel>
  );
}

const styles = StyleSheet.create({
  panel: { padding: Space.md, gap: Space.sm },
  headRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  headTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    flex: 1,
    minWidth: 220,
  },
  flexOne: { flex: 1, minWidth: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  group: { gap: Space.xxs },
  topicsWrap: {
    marginTop: Space.xs,
    paddingTop: Space.sm,
    borderTopWidth: 1,
    borderTopColor: Maple.border,
    gap: Space.sm,
  },
  topicsHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.xs,
  },
  topicList: { gap: Space.xs },
  topicRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSoft,
    borderWidth: 1,
    borderColor: Maple.blueSelected,
  },
  topicNum: {
    width: 24,
    height: 24,
    borderRadius: Radii.control,
    backgroundColor: Maple.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickBar: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs, paddingTop: Space.xxs },
});
