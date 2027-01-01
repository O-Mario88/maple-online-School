/**
 * The Skill Tree workspace: the learner's tree (the phone's list) with their next milestone, overall mastery, mastery by
 * subject and learning time beside it. It is the Skill Tree of Progress (/learn/progress?view=tree), and, read-only,
 * what a class teacher or parent reads of a learner (ViewedProgressScreen).
 */
import { useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, Type } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import {
  Activity,
  BySubject,
  Milestone,
  NodeDialog,
  OverallCard,
  SubjectTabs,
} from './ProgressParts';
import { Legend, PhoneTree, SkillTreeCard } from './SkillTree';
import { type Progress, useProgress } from './useProgress';
import { useLearnerProgress, useSubjectsProgress } from '@/lib/curriculum/progress-queries';
import { mockData } from '@/lib/mock';
import { useLearnerActivity, useLearnerMastery } from '@/lib/mastery/queries';

import { skillTreeProgress, topicOutcomes } from './skill-tree-data';

/** The signed-in learner's own tree; a design build draws the sample learner's. */
export function MySkillTree({ phone }: { phone: boolean }) {
  const sample = mockData()?.learner.progressMap;
  const progress = useLearnerProgress();
  if (sample) return <SkillTreeWorkspaceInner p={sample} phone={phone} />;
  return <LiveSkillTree phone={phone} curriculum={progress.data?.curriculum ?? null} subjectKeys={progress.data?.subjects.map((x) => x.subject.key) ?? []} />;
}

/**
 * The Skill Tree on the learner's mastery from the API: the signed-in learner's own, or with `viewed` a learner their
 * class teacher or parent reads, read-only and named in its copy.
 */
export function LiveSkillTree({
  phone,
  curriculum,
  subjectKeys,
  viewed,
}: {
  phone: boolean;
  curriculum: string | null;
  subjectKeys: readonly string[];
  viewed?: { id: number; name: string };
}) {
  const mastery = useLearnerMastery(undefined, viewed?.id);
  const activity = useLearnerActivity(true, viewed?.id);
  const outcomes = useSubjectsProgress(subjectKeys, topicOutcomes, viewed?.id);
  const p = useMemo(
    () =>
      mastery.data
        ? {
            ...skillTreeProgress(mastery.data, { curriculum, now: new Date(), activity: activity.data, outcomes, learner: viewed?.name }),
            readOnly: Boolean(viewed),
          }
        : null,
    [mastery.data, curriculum, activity.data, outcomes, viewed],
  );
  if (mastery.isPending) return <Loading label={viewed ? `Loading ${viewed.name}'s skill tree` : 'Loading your skill tree'} />;
  if (mastery.isError) {
    return (
      <View style={st.errorBox}>
        <ErrorText message={mastery.error.message} />
        <View style={st.row}>
          <Button label="Try Again" variant="secondary" size="compact" onPress={() => void mastery.refetch()} />
        </View>
      </View>
    );
  }
  if (!p || p.subjects.length === 0) {
    return (
      <View style={st.errorBox}>
        <Type role="body">
          {viewed
            ? `${viewed.name}'s skill tree appears once their subjects have topics to master.`
            : 'Your skill tree appears once your subjects have topics to master.'}
        </Type>
      </View>
    );
  }
  return <SkillTreeWorkspaceInner p={p} phone={phone} />;
}

/** The Skill Tree with its rail: subject tabs, the tree (or the phone's list), milestone, mastery and learning time. */
export function SkillTreeWorkspaceInner({ p, phone }: { p: Progress; phone: boolean }) {
  const s = useProgress(p);
  return (
    <View style={st.treeWrap}>
      {/* Unified full-width subject switcher bar */}
      <View style={st.subjectStrip}>
        {phone ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <SubjectTabs s={s} />
          </ScrollView>
        ) : (
          <SubjectTabs s={s} />
        )}
      </View>

      {/* Balanced 2-column layout on desktop (centered tree stage + matched-height contextual rail) */}
      <View style={[st.treeGrid, !phone && st.treeGridWide]}>
        {phone ? (
          <View style={st.phoneTreeCard}>
            <PhoneTree s={s} />
            <View style={st.legendWrap}>
              <Legend inline />
            </View>
          </View>
        ) : (
          <View style={st.treeStage}>
            <SkillTreeCard s={s} frameless />
          </View>
        )}

        <View style={[st.rail, !phone && st.railWide]}>
          <Milestone p={p} s={s} />
          <OverallCard p={p} s={s} />
          <BySubject s={s} />
          {!phone ? <Activity p={p} s={s} /> : null}
        </View>
      </View>

      <NodeDialog s={s} />
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row' },
  errorBox: {
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.panel,
    padding: Space.md,
    gap: Space.sm,
  },
  treeWrap: { gap: Space.sm },
  subjectStrip: {
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.panel,
    paddingHorizontal: Space.sm,
  },
  treeGrid: { gap: Space.md },
  treeGridWide: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Space.md,
  },
  treeStage: {
    flex: 1,
    minWidth: 0,
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.panel,
    padding: Space.md,
  },
  phoneTreeCard: {
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.panel,
    padding: Space.md,
    gap: Space.sm,
  },
  legendWrap: { alignItems: 'center', paddingTop: Space.xs },
  rail: { gap: Space.sm },
  railWide: { width: 380, flexShrink: 0 },
});
