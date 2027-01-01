/**
 * A learner's Progress page (/learn/progress; docs/curriculum-cbc.md, 7c; specification §36, §50–52): Overview (the
 * four measures, what is to do, what to work on next, feedback, marks and report cards), Subjects (each subject's
 * measures, opened by topic and outcome), Generic Skills (from assessed work) and Portfolio (their own work). The four
 * measures are kept apart and never added together. The Skill Tree and Mastery & Gaps came here from My Plan, whose
 * second page this is (Edwin, 1 Jan 2027). The view and an opened subject are kept in the address, so Back
 * and a shared link return to them. The curriculum named is the one the API measures against, never a default.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, ErrorText, Loading, Screen, Tap, Type, useShell } from '@/components/ui';
import { useOpenTabInView } from '@/components/ui/open-tab-in-view';
import { IconSize, Maple, Radii, Space } from '@/constants/maple';
import { PlanPages } from '@/features/learner/frame/SectionTabs';
import { useOptionalPortal } from '@/lib/portal-context';
import { levelLabel } from '@/features/learner/subjects/subject-library';
import { sumMeasures } from '@/lib/curriculum/progress';
import { useLearnerProgress } from '@/lib/curriculum/progress-queries';
import type { IconName } from '@/lib/icons';

import { MasteryIntelligenceSection } from './MasteryIntelligenceSection';
import { ProgressOverview } from './ProgressOverview';
import { ProgressPortfolio } from './ProgressPortfolio';
import { ProgressSkills } from './ProgressSkills';
import { ProgressSubjects } from './ProgressSubjects';
import { MySkillTree } from './SkillTreeWorkspace';

type ProgressTab = 'overview' | 'tree' | 'mastery' | 'subjects' | 'skills' | 'portfolio';

interface TabDef {
  readonly value: ProgressTab;
  readonly label: string;
  readonly icon: IconName;
}

const VIEWS: readonly TabDef[] = [
  { value: 'overview', label: 'Overview', icon: 'chart' },
  { value: 'tree', label: 'Skill Tree', icon: 'target' },
  { value: 'mastery', label: 'Mastery & Gaps', icon: 'chart' },
  { value: 'subjects', label: 'Subjects', icon: 'book' },
  { value: 'skills', label: 'Generic Skills', icon: 'bulb' },
  { value: 'portfolio', label: 'Portfolio', icon: 'folder' },
];

const KEY = /^(class|subject)-[1-9]\d{0,17}$/;

const one = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

function viewOf(param: string | undefined): ProgressTab {
  return VIEWS.some((v) => v.value === param) ? (param as ProgressTab) : 'overview';
}

export function LearnerProgressScreen() {
  const { wide } = useShell();
  const params = useLocalSearchParams<{ view?: string; subject?: string }>();
  const view = viewOf(one(params.view));
  const [strip, placed] = useOpenTabInView(view);
  const subjectParam = one(params.subject);
  const subject = subjectParam && KEY.test(subjectParam) ? subjectParam : null;
  const progress = useLearnerProgress();
  const portal = useOptionalPortal();

  // These read their own records, so they don't wait for the progress summary.
  const ownRecords = view === 'portfolio' || view === 'tree' || view === 'mastery';

  const show = (next: ProgressTab) => router.setParams({ view: next, subject: undefined });

  const data = progress.data;
  const firstSubject = data?.subjects[0];
  const className = firstSubject ? levelLabel(firstSubject.subject.level.name) : '';
  const curriculumName = data?.curriculum || firstSubject?.curriculum || '';
  const eyebrow = [curriculumName, className].filter(Boolean).join(' · ').toUpperCase();
  const totals = data ? sumMeasures(data.subjects) : null;
  const assessedOutcomes = totals
    ? totals.outcomes.demonstrating + totals.outcomes.developing + totals.outcomes.further_practice
    : 0;

  const badgeCount = (tab: ProgressTab): string | null => {
    if (!data) return null;
    if (tab === 'subjects' && data.subjects.length > 0) return String(data.subjects.length);
    if (tab === 'skills' && data.skills.length > 0) return String(data.skills.length);
    return null;
  };

  return (
    <Screen width="wide">
      <PlanPages open="progress" />
      <View style={st.hero}>
        <LinearGradient
          colors={[Maple.navyDeep, Maple.blue]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View style={[st.heroInner, wide && st.heroInnerWide]}>
          <View style={st.heroCopy}>
            {eyebrow ? (
              <Type role="eyebrow" tone="onDark">
                {eyebrow}
              </Type>
            ) : null}
            <Type role={wide ? 'displayTitle' : 'pageTitle'} tone="onDark" pageTitle>
              My Learning Progress
            </Type>
            <Type role="bodySecondary" tone="onDark">
              Track your curriculum coverage, activities handed in, practice exercises, teacher-assessed competency outcomes, generic skills and portfolio.
            </Type>

            {data ? (
              <View style={st.pills}>
                <HeroPill icon="target" label={`${assessedOutcomes}/${totals?.outcomes.of ?? 0} Outcomes Assessed`} />
                {data.to_do.length > 0 ? <HeroPill icon="clipboard" label={`${data.to_do.length} Pending`} /> : null}
              </View>
            ) : null}
          </View>

          <View style={st.heroActions}>
            <Button
              label="Subject Library"
              icon="layers"
              variant="secondary"
              size="compact"
              onPress={() => router.push('/learn/subjects')}
            />
            <Button
              label="My Assignments"
              icon="clipboard"
              variant="inverse"
              size="compact"
              onPress={() => router.push('/learn/assignments')}
            />
            {/* Parents read this page in the design build, and Career Compass is the learner's. */}
            {portal === 'learner' ? <Button label="Open Career Compass" icon="map" variant="inverse" size="compact" onPress={() => router.push('/learn/careers')} /> : null}
          </View>
        </View>
      </View>

      {/* Named by their words and count (WCAG 2.5.3), so no separate label. */}
      <View style={st.tabBar}>
        <ScrollView
          ref={strip}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={st.tabList}
          accessibilityRole="tablist">
          {VIEWS.map((t) => {
            const active = view === t.value;
            const count = badgeCount(t.value);
            return (
              <View key={t.value} onLayout={placed(t.value)}>
                <Tap
                  role="tab"
                  selected={active}
                  onPress={() => show(t.value)}
                  style={[st.tab, active && st.tabActive]}
                  hoverStyle={active ? undefined : st.hoverSoft}>
                  <Icon name={t.icon} size={IconSize.inline} color={active ? Maple.white : Maple.secondary} />
                  <Type role="label" tone={active ? 'onDark' : 'default'}>
                    {t.label}
                  </Type>
                  {count ? (
                    <View style={[st.countPill, active && st.countPillOn]}>
                      <Type role="meta" tone={active ? 'onDark' : 'default'}>
                        {count}
                      </Type>
                    </View>
                  ) : null}
                </Tap>
              </View>
            );
          })}
        </ScrollView>
      </View>

      {view === 'portfolio' ? <ProgressPortfolio /> : null}
      {view === 'tree' ? <MySkillTree phone={!wide} /> : null}
      {view === 'mastery' ? <MasteryIntelligenceSection /> : null}
      {!ownRecords && progress.isPending ? <Loading label="Loading your progress" /> : null}
      {!ownRecords && progress.isError ? (
        <View style={st.errorPanel}>
          <ErrorText message={progress.error.message} />
          <View style={st.row}>
            <Button label="Try Again" variant="secondary" size="compact" onPress={() => void progress.refetch()} />
          </View>
        </View>
      ) : null}
      {view === 'overview' && data ? (
        <ProgressOverview
          progress={data}
          onInspectSubject={(key) => router.setParams({ view: 'subjects', subject: key })}
          onViewAllSubjects={() => show('subjects')}
        />
      ) : null}
      {view === 'subjects' && data ? (
        <ProgressSubjects
          subjects={data.subjects}
          open={subject}
          onOpen={(key) => router.setParams({ subject: key ?? undefined })}
        />
      ) : null}
      {view === 'skills' && data ? <ProgressSkills skills={data.skills} /> : null}
    </Screen>
  );
}

function HeroPill({ icon, label }: { icon: IconName; label: string }) {
  return (
    <View style={st.heroPill}>
      <Icon name={icon} size={IconSize.inline - 2} color={Maple.white} />
      <Type role="meta" tone="onDark">
        {label}
      </Type>
    </View>
  );
}

const st = StyleSheet.create({
  hero: {
    borderRadius: Radii.panel,
    overflow: 'hidden',
    backgroundColor: Maple.navyDeep,
  },
  heroInner: {
    padding: Space.md,
    gap: Space.sm,
  },
  heroInnerWide: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
  },
  heroCopy: { flex: 1, minWidth: 240, gap: Space.xs },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs, paddingTop: Space.xs },
  heroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xxs,
    paddingVertical: Space.xxs,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.pill,
    backgroundColor: Maple.onBlueTint,
  },
  heroActions: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs, alignItems: 'center' },
  tabBar: {
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.panel,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.sm,
  },
  tabList: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.md,
    borderRadius: Radii.controlLarge,
  },
  tabActive: { backgroundColor: Maple.blue },
  countPill: {
    paddingHorizontal: Space.xs,
    paddingVertical: 1,
    borderRadius: Radii.pill,
    backgroundColor: Maple.blueSoft,
  },
  countPillOn: { backgroundColor: Maple.onBlueTint },
  hoverSoft: { backgroundColor: Maple.blueSoft },
  errorPanel: {
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.panel,
    padding: Space.md,
    gap: Space.sm,
  },
  row: { flexDirection: 'row' },
});
