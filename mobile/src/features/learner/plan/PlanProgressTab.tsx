/**
 * Integrated "My Skill Tree & Progress" tab inside My Personalized Learning Plan (/learn/plan?tab=progress).
 *
 * Eliminates duplicate headers, nested borders, and dead whitespace:
 * - Defaults directly to the interactive Skill Tree paired with a contextual side rail
 *   (Next Milestone, Overall Mastery, and Mastery by Subject) so desktop width is 100% utilized.
 * - Provides a single compact segmented strip to switch between Skill Tree, NCDC Measures,
 *   Subjects & Outcomes, Generic Skills, and Portfolio.
 */
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, ErrorText, Loading, Tap, Type } from '@/components/ui';
import { IconSize, Maple, Radii, Space } from '@/constants/maple';
import { MasteryIntelligenceSection } from '@/features/learner/progress/MasteryIntelligenceSection';
import { ProgressOverview } from '@/features/learner/progress/ProgressOverview';
import { ProgressPortfolio } from '@/features/learner/progress/ProgressPortfolio';
import { ProgressSkills } from '@/features/learner/progress/ProgressSkills';
import { ProgressSubjects } from '@/features/learner/progress/ProgressSubjects';
import {
  Activity,
  BySubject,
  Milestone,
  NodeDialog,
  OverallCard,
  SubjectTabs,
} from '@/features/learner/progress/ProgressParts';
import { Legend, PhoneTree, SkillTreeCard } from '@/features/learner/progress/SkillTree';
import { type Progress, useProgress } from '@/features/learner/progress/useProgress';
import { useLearnerProgress, useSubjectsProgress } from '@/lib/curriculum/progress-queries';
import { useLearnerActivity, useLearnerMastery } from '@/lib/mastery/queries';
import type { IconName } from '@/lib/icons';
import { mockData } from '@/lib/mock';

import { skillTreeProgress, topicOutcomes } from './skill-tree-data';

type SubView = 'tree' | 'mastery' | 'overview' | 'subjects' | 'skills' | 'portfolio';

const SUB_VIEWS: readonly { key: SubView; label: string; icon: IconName }[] = [
  { key: 'tree', label: 'Skill Tree', icon: 'share' },
  { key: 'mastery', label: 'Mastery Matrix & Gaps', icon: 'target' },
  { key: 'overview', label: 'CBC Measures', icon: 'chart' },
  { key: 'subjects', label: 'Subjects & Outcomes', icon: 'book' },
  { key: 'skills', label: 'Generic Skills', icon: 'bulb' },
  { key: 'portfolio', label: 'Portfolio', icon: 'folder' },
];

export function PlanProgressTab({ phone }: { phone: boolean }) {
  const mock = mockData();
  const [sub, setSub] = useState<SubView>('tree');
  const [openSubject, setOpenSubject] = useState<string | null>(null);
  const progress = useLearnerProgress();

  return (
    <View style={st.wrap}>
      {/* Compact inline segmented sub-navigation (no redundant outer box or duplicate CTA) */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist" accessibilityLabel="Views of my progress" contentContainerStyle={st.segmentRow}>
        {SUB_VIEWS.map((v) => {
          const active = sub === v.key;
          return (
            <Tap
              key={v.key}
              role="tab"
              selected={active}
              label={v.label}
              onPress={() => {
                setSub(v.key);
                if (v.key !== 'subjects') setOpenSubject(null);
              }}
              style={[st.seg, active && st.segOn]}
              hoverStyle={active ? undefined : st.hoverSoft}>
              <Icon name={v.icon} size={IconSize.inline - 1} color={active ? Maple.white : Maple.secondary} />
              <Type role="meta" tone={active ? 'onDark' : 'default'}>
                {v.label}
              </Type>
            </Tap>
          );
        })}
      </ScrollView>

      {sub === 'mastery' ? (
        <MasteryIntelligenceSection />
      ) : sub === 'tree' ? (
        mock ? (
          <SkillTreeWorkspaceInner p={mock.learner.progressMap} phone={phone} />
        ) : (
          <LiveSkillTree phone={phone} curriculum={progress.data?.curriculum ?? null} subjectKeys={progress.data?.subjects.map((x) => x.subject.key) ?? []} />
        )
      ) : sub === 'portfolio' ? (
        <ProgressPortfolio />
      ) : progress.isPending ? (
        <Loading label="Loading your CBC progress" />
      ) : progress.isError ? (
        <View style={st.errorBox}>
          <ErrorText message={progress.error.message} />
          <View style={st.row}>
            <Button label="Try Again" variant="secondary" size="compact" onPress={() => void progress.refetch()} />
          </View>
        </View>
      ) : progress.data ? (
        sub === 'overview' ? (
          <ProgressOverview
            progress={progress.data}
            embedded
            onInspectSubject={(key) => {
              setOpenSubject(key);
              setSub('subjects');
            }}
            onViewAllSubjects={() => {
              setOpenSubject(null);
              setSub('subjects');
            }}
          />
        ) : sub === 'subjects' ? (
          <ProgressSubjects
            subjects={progress.data.subjects}
            open={openSubject}
            onOpen={setOpenSubject}
          />
        ) : (
          <ProgressSkills skills={progress.data.skills} />
        )
      ) : null}
    </View>
  );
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
  wrap: { gap: Space.sm },
  row: { flexDirection: 'row' },
  segmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingVertical: Space.xxs,
  },
  seg: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.controlLarge,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.white,
  },
  segOn: {
    backgroundColor: Maple.blue,
    borderColor: Maple.blue,
  },
  hoverSoft: { backgroundColor: Maple.blueSoft },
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
