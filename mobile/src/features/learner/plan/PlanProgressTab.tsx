/**
 * Integrated "My Skill Tree & Progress" tab inside My Personalized Learning Plan (/learn/plan?tab=progress).
 *
 * Eliminates duplicate headers, nested borders, and dead whitespace:
 * - Defaults directly to the interactive Skill Tree paired with a contextual side rail
 *   (Next Milestone, Overall Mastery, and Mastery by Subject) so desktop width is 100% utilized.
 * - Provides a single compact segmented strip to switch between Skill Tree, NCDC Measures,
 *   Subjects & Outcomes, Generic Skills, and Portfolio.
 */
import { useState } from 'react';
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
import { useProgress } from '@/features/learner/progress/useProgress';
import { useLearnerProgress } from '@/lib/curriculum/progress-queries';
import type { IconName } from '@/lib/icons';
import { mockData } from '@/lib/mock';

type SubView = 'tree' | 'mastery' | 'overview' | 'subjects' | 'skills' | 'portfolio';

const SUB_VIEWS: readonly { key: SubView; label: string; icon: IconName }[] = [
  { key: 'tree', label: 'Skill Tree', icon: 'share' },
  { key: 'mastery', label: 'Mastery Matrix & Gaps', icon: 'target' },
  { key: 'overview', label: 'NCDC Measures', icon: 'chart' },
  { key: 'subjects', label: 'Subjects & Outcomes', icon: 'book' },
  { key: 'skills', label: 'Generic Skills', icon: 'bulb' },
  { key: 'portfolio', label: 'Portfolio', icon: 'folder' },
];

export function PlanProgressTab({ phone }: { phone: boolean }) {
  const mock = mockData();
  const [sub, setSub] = useState<SubView>(mock ? 'tree' : 'overview');
  const [openSubject, setOpenSubject] = useState<string | null>(null);
  const progress = useLearnerProgress();

  return (
    <View style={st.wrap}>
      {/* Compact inline segmented sub-navigation (no redundant outer box or duplicate CTA) */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.segmentRow}>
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
          <SkillTreeWorkspace phone={phone} />
        ) : progress.data ? (
          <ProgressSubjects
            subjects={progress.data.subjects}
            open={openSubject}
            onOpen={setOpenSubject}
          />
        ) : progress.isPending ? (
          <Loading label="Loading your skill tree" />
        ) : null
      ) : sub === 'portfolio' ? (
        <ProgressPortfolio />
      ) : progress.isPending ? (
        <Loading label="Loading your NCDC progress" />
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

function SkillTreeWorkspace({ phone }: { phone: boolean }) {
  const mock = mockData();
  if (!mock) return null;
  return <SkillTreeWorkspaceInner p={mock.learner.progressMap} phone={phone} />;
}

function SkillTreeWorkspaceInner({
  p,
  phone,
}: {
  p: NonNullable<ReturnType<typeof mockData>>['learner']['progressMap'];
  phone: boolean;
}) {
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
