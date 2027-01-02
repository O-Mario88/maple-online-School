/**
 * My Personalized Learning Plan (/learn/plan):
 * Pixel-faithful executive redesign matching the approved reference screenshot, aligned with
 * Maple's global navbar (PAGE_MAX_WIDTH + PAGE_GUTTER) and backed by the live Go API
 * (useSubjectLibrary, useLearnerProgress, useAssignments, useLessons, useMe) on real builds
 * and Uganda NCDC curriculum data on design preview builds.
 *
 * The first of My Plan's three pages: what the learner has shown is on Progress, and where it leads on Career Compass
 * (Edwin, 1 Jan 2027).
 */
import { LinearGradient } from 'expo-linear-gradient';
import { type Href, router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Badge, Button, ErrorText, Loading, Screen, Tap, Type, usePageTitle, useShell } from '@/components/ui';
import { useOpenTabInView } from '@/components/ui/open-tab-in-view';
import { Sheet } from '@/components/ui/Sheet';
import { IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Overlay, Palette } from '@/constants/palette';
import { Breakpoints } from '@/constants/theme';
import { CareerPathPanel } from '@/features/learner/careers/CareerPath';
import { ProgressRing } from '@/features/learner/exam/ExamNav';
import { PlanPages } from '@/features/learner/frame/SectionTabs';
import type { VideoLessonItem } from '@/features/learner/lessons/videoLessons';
import { levelLabel } from '@/features/learner/subjects/subject-library';
import { subjectHrefFor } from '@/features/learner/subjects/subject-nav';
import { subjectLook } from '@/features/learner/subjects/SubjectParts';
import { useSubjectLibrary } from '@/features/learner/subjects/subjects-api';
import { useCareerCompass } from '@/features/learner/careers/compass-api';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { useLearnerProgress } from '@/lib/curriculum/progress-queries';
import { useLearnerPlan, useSaveLearnerPlan, useStudyPlan } from '@/lib/learner-plan/queries';
import type { IconName } from '@/lib/icons';
import { useAssignments, useGrades, useSubmissions } from '@/lib/learning/queries';
import { studentWork } from '@/lib/learning/work';
import { useLearnerMastery } from '@/lib/mastery/queries';
import { skillsSummary } from '@/lib/mastery/readiness';
import { mockData } from '@/lib/mock';
import { useWindowDimensions } from '@/lib/window-size';
import type { MockData } from '@/mock';

import {
  levelFor,
  NOT_ASSESSED,
  standing,
  overallProgress,
  type PlanTab,
  planTabFromLink,
  phaseStatus,
  planCheer, planStatus,
  scalePhases,
  subjectAction,
  type SubjectLevel,
} from './plan';
import { GoalsTab } from './PlanGoals';
import { PlanReadiness } from './PlanReadiness';
import { RecsTab } from './PlanRecs';
import { ScheduleTab } from './PlanSchedule';
import { SubjectsTab } from './PlanSubjects';
import { type Kept, mineOf, planFromApi, withStudy } from './plan-api';
import { PlanSaveContext } from './plan-save';
import { usePlan } from './PlanViews';

type Plan = MockData['learner']['learnerPlan'];

const HERO_ART = require('@/assets/images/plan-hero-banner.jpg') as number;
const JOURNEY_ART = require('@/assets/images/plan-journey-mountains.jpg') as number;

const PLAN_TAB_DEFS: readonly { key: PlanTab; label: string; icon: IconName }[] = [
  { key: 'plan', label: 'Overview', icon: 'layers' },
  { key: 'career', label: 'Career Path', icon: 'map' },
  { key: 'subject', label: 'By Subject', icon: 'grid' },
  { key: 'schedule', label: 'Study Schedule', icon: 'calendar' },
  { key: 'goals', label: 'Goals & Milestones', icon: 'flag' },
  { key: 'recs', label: 'Recommendations', icon: 'bulb' },
];

const LEVEL_TONE: Readonly<Record<SubjectLevel, 'accent' | 'good' | 'warning' | 'neutral'>> = {
  Strong: 'accent',
  Good: 'good',
  Developing: 'warning',
  [NOT_ASSESSED]: 'neutral',
};

const SUBJECT_TILE_BG: Readonly<Record<string, string>> = {
  Mathematics: Maple.blue,
  Physics: Palette.indigo800,
  Chemistry: Maple.successText,
  Biology: Palette.green600,
  English: Palette.pink600,
};

const PHASE_ICONS: readonly IconName[] = ['book', 'atom', 'layers', 'flag'];

const SUPPORT_BULLETS: readonly string[] = [
  'Builds a strong foundation in Mathematics and Science.',
  'Develops problem-solving and practical skills.',
  'Prepares you for UNEB exams and future studies.',
  'Builds discipline, consistency and confidence.',
];

interface LiveDerivedPlan {
  plan: Plan;
  lessons: readonly VideoLessonItem[];
  firstName: string;
  careerTitle: string;
}

type Resolved = { state: 'ready'; value: LiveDerivedPlan } | { state: 'loading' } | { state: 'failed'; message: string };

const CAREER_FALLBACK = 'your career goal';

/**
 * The plan the page draws: the design's sample plan in the design build; in the real app the learner's
 * plan from the Go API with their level, records and Career Compass goal, once all have loaded.
 */
function useResolvedPlan(): Resolved {
  const mock = useMemo(() => mockData(), []);
  const live = !mock;
  const me = useMe();
  const planQuery = useLearnerPlan(live);
  // Teachers' study tasks: when they can't load, the plan still opens without them.
  const studyQuery = useStudyPlan(live);
  const subjectsQuery = useSubjectLibrary();
  const progressQuery = useLearnerProgress();
  const compassQuery = useCareerCompass(live);
  const assignmentsQuery = useAssignments();
  const submissionsQuery = useSubmissions();
  const gradesQuery = useGrades();

  return useMemo((): Resolved => {
    const rawName = me.data?.full_name || mock?.learner.learnerHome.name || 'Daniel Okello';
    const firstName = rawName.trim().split(/\s+/)[0] || 'Daniel';

    if (mock) {
      return { state: 'ready', value: { plan: mock.learner.learnerPlan, lessons: mock.learner.videoHub.lessons, firstName, careerTitle: 'Nurse' } };
    }
    if (planQuery.isError) return { state: 'failed', message: planQuery.error.message };
    const settled = (q: { isPending: boolean; isError: boolean }) => !q.isPending || q.isError;
    if (!planQuery.data || !settled(subjectsQuery) || !settled(progressQuery) || !settled(compassQuery)) return { state: 'loading' };

    const lib = subjectsQuery.data;
    const prog = progressQuery.data;
    const firstLevel = lib?.context.levels[0];
    const level = firstLevel ? `${levelLabel(firstLevel.name)} · ${lib?.context.curriculum || 'Uganda CBC'}` : 'Uganda CBC';

    // What the learner has opened, attended and handed in of each subject, the furthest class where a subject repeats.
    const coverage: Record<string, { done: number; of: number }> = {};
    // Of the learning outcomes a teacher has assessed in each subject, the share they have shown.
    const shown: Record<string, number> = {};
    for (const s of prog?.subjects ?? []) {
      const had = coverage[s.subject.name];
      const share = (c: { done: number; of: number }) => (c.of > 0 ? c.done / c.of : 0);
      const mine = { done: s.coverage.done + s.activities.done, of: s.coverage.of + s.activities.of };
      if (!had || share(mine) > share(had)) coverage[s.subject.name] = mine;
      const o = s.outcomes;
      const assessed = o.demonstrating + o.developing + o.further_practice;
      if (assessed > 0) shown[s.subject.name] = Math.max(shown[s.subject.name] ?? 0, o.demonstrating / assessed);
    }

    const pendingWork = studentWork(assignmentsQuery.data ?? [], submissionsQuery.data ?? [], gradesQuery.data ?? []).filter((w) => w.state === 'todo');
    const derived: Plan['focus'] = [
      ...(prog?.to_do ?? []).slice(0, 3).map((t) => ({
        id: `todo-${t.activity_id}`,
        text: `${t.subject_name} · ${t.title}`,
        done: false,
        href: subjectHrefFor(t.subject_name, { tab: 'projects' }),
      })),
      ...pendingWork.slice(0, 2).map((w) => ({
        id: `asg-${w.assessmentId}`,
        text: `Assignment · ${w.title}`,
        done: false,
        href: { pathname: '/learn/assignments/[id]', params: { id: String(w.assessmentId) } } as Href,
      })),
    ];
    const focus: Plan['focus'] = derived.length
      ? derived
      : [
          { id: 'live-f1', text: 'Open your Subject Library and continue your next topic', done: false, href: '/learn/subjects' as Href },
          { id: 'live-f2', text: 'Review your learning outcomes in Progress', done: false, href: '/learn/progress' as Href },
        ];

    const plan = withStudy(planFromApi(planQuery.data, {
      base: API_URL,
      level,
      look: (name) => ({ icon: subjectLook(name).icon, tint: SUBJECT_TILE_BG[name] ?? Maple.blue }),
      coverage,
      shown,
      focus,
    }), studyQuery.data);
    const compass = compassQuery.data;
    const goalCareer = compass?.compass.careers.find((c) => compass.mine.saved_careers.includes(c.id));
    return { state: 'ready', value: { plan, lessons: [], firstName, careerTitle: goalCareer?.title ?? CAREER_FALLBACK } };
  }, [mock, me.data, planQuery.data, planQuery.isError, planQuery.error, subjectsQuery, progressQuery, compassQuery, assignmentsQuery.data, submissionsQuery.data, gradesQuery.data, studyQuery.data]);
}

export function PersonalizedPlanScreen({ startTab }: { startTab?: string }) {
  const resolved = useResolvedPlan();
  const save = useSaveLearnerPlan();
  const addable = resolved.state === 'ready' ? resolved.value.plan.addable : null;
  const persist = useCallback((kept: Kept) => save(mineOf(kept, addable ?? [])), [save, addable]);
  if (resolved.state !== 'ready') {
    return (
      <Screen width="wide" above={<PlanPages open="plan" />}>
        {resolved.state === 'loading' ? <Loading label="Loading your learning plan" /> : <ErrorText message={resolved.message} />}
      </Screen>
    );
  }
  return (
    <PlanSaveContext.Provider value={mockData() ? null : persist}>
      <PlanPage resolved={resolved.value} startTab={startTab} />
    </PlanSaveContext.Provider>
  );
}

function PlanPage({ resolved, startTab }: { resolved: LiveDerivedPlan; startTab?: string }) {
  const titleType = usePageTitle();
  const { wide } = useShell();
  // Four cards in a row need a laptop's width; a tablet gets them two and two.
  const { width } = useWindowDimensions();
  const pairs = wide && width < Breakpoints.extraWide;
  const { plan, lessons, firstName, careerTitle } = resolved;
  const mastery = useLearnerMastery();
  const p = usePlan(plan, lessons, startTab);
  const [strip, placed] = useOpenTabInView(p.tab);
  const skills = skillsSummary(mastery.data, p.subjects.map((s) => s.name));
  const topEvidenceNote = mastery.data?.motivational_feedback?.[0] ?? null;

  // Sync URL ?tab= when switching tabs so Back / refresh restores the exact tab
  const selectTab = (next: PlanTab) => {
    p.setTab(next);
    router.setParams({ tab: next === 'plan' ? undefined : next });
  };

  // Override if URL param changed externally
  const [lastParam, setLastParam] = useState(startTab);
  if (startTab !== lastParam) {
    setLastParam(startTab);
    const parsed = planTabFromLink(startTab);
    if (parsed) p.setTab(parsed);
  }

  const subjects = p.subjects;
  const overall = overallProgress(subjects.map((x) => x.progress));
  const status = planStatus(overall, p.week, p.weeks);
  const cheer = planCheer(overall, status);
  const doneFocusCount = p.focus.filter((f) => f.done).length;
  const totalFocusCount = Math.max(1, p.focus.length);
  const phases = scalePhases(plan.phases, plan.weeks, p.weeks);

  const isOverview = p.tab === 'plan';

  return (
    <Screen width="wide" above={<PlanPages open="plan" />}>
      {/* 1. FULL PANORAMIC HERO + FLOATING STAT STRIP ON OVERVIEW; COMPACT CONTEXT BAR ON SUB-TABS */}
      {isOverview ? (
        <View style={st.heroWrap}>
          <View style={[st.heroBanner, wide ? st.heroBannerWide : st.heroBannerPhone]}>
            <Image decorative source={HERO_ART} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="center" />
            <LinearGradient
              colors={[Overlay.tint0B1424A92, Overlay.tint0B1A3FA35, Overlay.tint0B1A3FA0]}
              locations={[0, 0.42, 0.72]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={StyleSheet.absoluteFill}
            />
            <View style={[st.heroContent, wide && st.heroContentWide]}>
              {/* Left: Gold accent bar + Two-tone Title + Subtitle */}
              <View style={st.heroLeft}>
                <View style={st.titleLockup}>
                  <View style={st.goldRule} />
                  <View style={st.grow}>
                    <Type role="pageTitle" tone="onDark" pageTitle>
                      My Personalized
                    </Type>
                    <Text style={[titleType, st.goldTitle]}>
                      Learning Plan
                    </Text>
                  </View>
                </View>
                <Type role="bodySecondary" tone="onDark" style={st.heroSub}>
                  A clear, focused plan to build your knowledge, achieve your goals and become the best version of yourself.
                </Type>
              </View>

              {/* Center-Right: Motivational steps (desktop) */}
              {wide ? (
                <View style={st.mottoCol}>
                  <Type role="label" tone="onDark">
                    Learn
                  </Type>
                  <Type role="label" tone="onDark">
                    Practise
                  </Type>
                  <Type role="label" tone="onDark">
                    Apply
                  </Type>
                  <View style={st.achieveWrap}>
                    <Text style={[TypeScale.sectionTitle, st.goldTitle]}>Achieve!</Text>
                    <View style={st.achieveBar} />
                  </View>
                </View>
              ) : null}

              {/* Far Right: Translucent Quote Card */}
              {wide ? (
                <View style={st.quoteCard}>
                  <Type role="sectionTitle" tone="onDark">
                    “
                  </Type>
                  <Type role="label" tone="onDark">
                    Small, consistent effort today leads to big achievements tomorrow.
                  </Type>
                </View>
              ) : null}
            </View>
          </View>

          {/* Overlapping 4-Card Stat Strip */}
          <View style={[st.statStrip, wide && st.statStripWide, pairs && st.statStripPairs]}>
            {/* Card 1: My Goal */}
            <Tap
              role="button"
              hint="Edit"
              onPress={() => p.setAdjusting(true)}
              style={[st.statCard, wide && st.statGoal, pairs && st.statHalf]}
              hoverStyle={st.hoverSoft}>
              <View style={[st.statIconCircle, { backgroundColor: Palette.pink100b }]}>
                <Icon name="target" size={IconSize.standard} color={Palette.pink600} />
              </View>
              <View style={st.grow}>
                <Type role="meta">My Goal</Type>
                <Type role="label" lines={2}>
                  {p.goal}
                </Type>
              </View>
              <Icon name="edit" size={IconSize.inline} color={Maple.secondary} />
            </Tap>

            {/* Card 2: My Level */}
            <View style={[st.statCard, wide && st.statLevel, pairs && st.statHalf]}>
              <View style={[st.statIconCircle, { backgroundColor: Maple.blueSelected }]}>
                <Icon name="chart" size={IconSize.standard} color={Maple.blue} />
              </View>
              <View style={st.grow}>
                <Type role="meta">My Level</Type>
                <Type role="label" lines={2}>
                  {p.plan.level}
                </Type>
              </View>
            </View>

            {/* Card 3: Target Date + Overall Progress */}
            <View style={[st.statCard, st.statCombined, wide && st.statCombinedWide, pairs && st.statHalf]}>
              <Tap
                role="button"
                hint="Edit"
                onPress={() => p.setAdjusting(true)}
                style={st.combinedPart}
                hoverStyle={st.hoverSoft}>
                <View style={[st.statIconCircle, { backgroundColor: Maple.blueSoft }]}>
                  <Icon name="calendar" size={IconSize.standard} color={Maple.blue} />
                </View>
                <View style={st.grow}>
                  <Type role="meta">Target Date</Type>
                  <Type role="label">{p.target}</Type>
                </View>
                <Icon name="edit" size={IconSize.inline} color={Maple.secondary} />
              </Tap>

              {wide ? <View style={st.statDivider} /> : null}

              <Tap
                role="button"
                hint="Review progress"
                onPress={() => router.push('/learn/progress')}
                style={st.combinedPart}
                hoverStyle={st.hoverSoft}>
                <ProgressRing
                  value={overall / 100}
                  size={52}
                  stroke={6}
                  color={Maple.successText}
                  track={Maple.blueSelected}
                  labelSize={13}
                />
                <View style={st.grow}>
                  <Type role="label">Overall Progress</Type>
                  <Badge label={status} tone={status === 'Behind' ? 'warning' : status === 'On track' ? 'good' : 'neutral'} />
                </View>
                <Icon name="chevronRight" size={IconSize.inline} color={Maple.navy} />
              </Tap>
            </View>

            {/* Card 4: how the plan is going, in words */}
            <Tap
              role="button"
              onPress={() => router.push('/learn/progress')}
              style={[st.statCard, st.greatCard, wide && st.statGreat, pairs && st.statHalf]}
              hoverStyle={st.hoverWarm}>
              <View style={st.trophyBadge}>
                <Icon name="trophy" size={IconSize.standard} color={Maple.warning} />
              </View>
              <View style={st.grow}>
                <Type role="label">{cheer.title}</Type>
                <Type role="meta" lines={2}>
                  {cheer.body}
                </Type>
                <Text style={[TypeScale.meta, st.blueText, st.review]}>Review progress</Text>
              </View>
            </Tap>
          </View>
        </View>
      ) : (
        <View style={st.compactHeader}>
          <View style={st.compactLeft}>
            <View style={st.compactGoldRule} />
            <View style={st.grow}>
              <Type role="pageTitle">My Personalized Learning Plan</Type>
              <Type role="meta" lines={1}>
                {`${p.goal} · ${p.plan.level} · Target ${p.target}`}
              </Type>
            </View>
          </View>
          <View style={st.compactRight}>
            <Badge label={`${overall}% · ${status}`} tone={status === 'Behind' ? 'warning' : status === 'On track' ? 'good' : 'neutral'} />
            <Button
              label="Adjust Plan"
              variant="secondary"
              size="compact"
              icon="filter"
              onPress={() => p.setAdjusting(true)}
            />
          </View>
        </View>
      )}

      {/* 2. HORIZONTAL NAVIGATION TAB BAR */}
      <View style={st.tabStrip}>
        <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist" accessibilityLabel="Parts of my plan" contentContainerStyle={st.tabList}>
          {PLAN_TAB_DEFS.map((t) => {
            const on = p.tab === t.key;
            return (
              <Tap
                key={t.key}
                role="tab"
                selected={on}
                label={t.label}
                onPress={() => selectTab(t.key)}
                onLayout={placed(t.key)}
                style={[st.tab, on && st.tabActive]}
                hoverStyle={on ? undefined : st.hoverSoft}>
                <Icon name={t.icon} size={IconSize.inline} color={on ? Maple.white : Maple.navy} />
                <Type role="label" tone={on ? 'onDark' : 'default'}>
                  {t.label}
                </Type>
              </Tap>
            );
          })}
        </ScrollView>
      </View>

      {/* 3. ACTIVE TAB CONTENT */}
      {p.tab === 'career' ? (
        <CareerPathPanel phone={!wide} />
      ) : p.tab === 'subject' ? (
        <SubjectsTab p={p} phone={!wide} />
      ) : p.tab === 'schedule' ? (
        <ScheduleTab p={p} phone={!wide} />
      ) : p.tab === 'goals' ? (
        <GoalsTab p={p} phone={!wide} />
      ) : p.tab === 'recs' ? (
        <RecsTab p={p} phone={!wide} />
      ) : (
        /* MAIN 2-COLUMN MY PLAN OVERVIEW (Pixel-matched to Reference Screenshot) */
        <View style={[st.grid, wide && st.gridWide]}>
          {/* LEFT MAIN COLUMN (~66%) */}
          <View style={st.leftCol}>
            {/* Card A: My Learning Journey (Scenic Mountain Roadmap) */}
            <View style={st.card}>
              <View style={st.cardHead}>
                <View style={st.headIconSoft}>
                  <Icon name="map" size={IconSize.standard} color={Maple.blue} />
                </View>
                <View style={st.grow}>
                  <Type role="sectionTitle">My Learning Journey</Type>
                  <Type role="meta">A step-by-step plan to reach your goal.</Type>
                </View>
                {wide ? (
                  <View style={st.planForRow}>
                    <Icon name="calendar" size={IconSize.inline} color={Maple.navy} />
                    <Type role="meta">{`Plan for: ${p.weeks} weeks`}</Type>
                  </View>
                ) : null}
                <Tap
                  role="button"
                  label="Adjust Plan"
                  onPress={() => p.setAdjusting(true)}
                  style={st.adjustBtn}
                  hoverStyle={st.hoverSoft}>
                  <Icon name="filter" size={IconSize.inline} color={Maple.blue} />
                  <Text style={[TypeScale.label, st.blueText]}>Adjust Plan</Text>
                </Tap>
              </View>

              {/* Mountain Horizon Canvas with 4 Connected Frosted Milestone Cards */}
              <View style={st.journeyCanvas}>
                <Image
                  decorative
                  source={JOURNEY_ART}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  contentPosition="bottom"
                />
                {wide ? <View style={st.dashedLine} pointerEvents="none" /> : null}
                <View style={[st.phasesRow, !wide && st.phasesStack]}>
                  {phases.map((ph, idx) => {
                    const state = phaseStatus(ph, p.week);
                    const isDone = state === 'done';
                    const isCurrent = state === 'current';
                    const iconName = PHASE_ICONS[idx % PHASE_ICONS.length];
                    return (
                      <View
                        key={ph.title}
                        style={[
                          st.phaseCard,
                          isDone && st.phaseCardDone,
                          isCurrent && st.phaseCardCurrent,
                        ]}>
                        {/* Floating top status node */}
                        <View
                          style={[
                            st.phaseDot,
                            isDone && st.phaseDotDone,
                            isCurrent && st.phaseDotCurrent,
                          ]}>
                          <Icon
                            name={isDone ? 'check' : isCurrent ? 'playFill' : iconName}
                            size={IconSize.inline - 2}
                            color={isDone ? Maple.white : isCurrent ? Maple.blue : Maple.navy}
                          />
                        </View>
                        <View style={st.phaseTitleRow}>
                          <Icon name={iconName} size={IconSize.inline} color={Maple.navy} />
                          <Type role="label" lines={2} style={st.grow}>
                            {ph.title}
                          </Type>
                        </View>
                        <Type role="meta">{`Weeks ${ph.from} – ${ph.to}`}</Type>
                        <Badge
                          label={isDone ? 'Completed' : isCurrent ? 'In Progress' : 'Upcoming'}
                          tone={isDone ? 'good' : isCurrent ? 'accent' : 'neutral'}
                        />
                      </View>
                    );
                  })}
                </View>
              </View>
            </View>

            {/* Card B: My Subjects Plan Table */}
            <View style={st.card}>
              <View style={st.cardHead}>
                <View style={st.headIconSoft}>
                  <Icon name="layers" size={IconSize.standard} color={Maple.blue} />
                </View>
                <View style={wide ? st.grow : st.headWords}>
                  <Type role="sectionTitle">My Subjects Plan</Type>
                  <Type role="meta">Your focus areas, progress and next steps.</Type>
                </View>
                <Tap
                  role="button"
                  label={`Learning Style: ${p.style}. Change`}
                  onPress={() => p.setAdjusting(true)}
                  style={st.stylePill}
                  hoverStyle={st.hoverSoft}>
                  <Icon name="screen" size={IconSize.inline} color={Maple.navy} />
                  <Type role="meta">{`Learning Style: ${p.style}`}</Type>
                  <Icon name="chevronDown" size={IconSize.inline - 2} color={Maple.navy} />
                </Tap>
              </View>

              {wide ? (
                <View style={st.tableHeader}>
                  <Type role="meta" style={st.colSubject}>
                    Subject
                  </Type>
                  <Type role="meta" style={st.colLevel}>
                    Current Level
                  </Type>
                  <Type role="meta" style={st.colProgress}>
                    Progress
                  </Type>
                  <Type role="meta" style={st.colFocus}>
                    Next Focus
                  </Type>
                  <Type role="meta" style={st.colAction}>
                    Action
                  </Type>
                </View>
              ) : null}

              {subjects.length === 0 ? (
                <View style={st.emptySubjects}>
                  <Type role="bodySecondary">Your enrolled subjects will appear here once set up.</Type>
                  <Button label="Set Up Subjects" size="compact" onPress={() => router.push('/get-started')} />
                </View>
              ) : (
                <View style={st.tableBody}>
                  {subjects.map((sub, i) => {
                    const lvl = levelFor(standing(sub));
                    const tone = LEVEL_TONE[lvl];
                    const action = subjectAction(standing(sub));
                    const pct = Math.round(sub.progress * 100);
                    const iconBg = SUBJECT_TILE_BG[sub.name] ?? sub.tint ?? Maple.blue;
                    const barColor = sub.progress >= 0.65 ? Maple.successText : Maple.warning;
                    const openHub = () => router.push(subjectHrefFor(sub.name));

                    return wide ? (
                      <View key={sub.name} style={[st.tableRow, i > 0 && st.rowRule]}>
                        <Tap
                          role="link"
                          label={`Open ${sub.name} subject hub`}
                          onPress={openHub}
                          style={[st.colSubject, st.subCell]}
                          hoverStyle={st.hoverSoft}>
                          <View style={[st.subIcon, { backgroundColor: iconBg }]}>
                            <Icon name={sub.icon} size={IconSize.inline} color={Maple.white} />
                          </View>
                          <Type role="label" lines={1}>
                            {sub.name}
                          </Type>
                        </Tap>

                        <View style={st.colLevel}>
                          <Badge label={lvl} tone={tone} />
                        </View>

                        <View style={[st.colProgress, st.progCell]}>
                          <Type role="label">{`${pct}%`}</Type>
                          <View style={st.barTrack}>
                            <View style={[st.barFill, { width: `${Math.max(4, pct)}%`, backgroundColor: barColor }]} />
                          </View>
                        </View>

                        <View style={st.colFocus}>
                          <Type role="meta" lines={2}>
                            {sub.next}
                          </Type>
                        </View>

                        <View style={st.colAction}>
                          <Tap
                            role="button"
                            label={`${action} ${sub.name}`}
                            onPress={openHub}
                            style={action === 'Continue' ? st.continueBtn : st.reviewBtn}
                            hoverStyle={action === 'Continue' ? st.continueHover : st.hoverSoft}>
                            <Icon
                              name={action === 'Continue' ? 'playFill' : 'book'}
                              size={IconSize.inline - 3}
                              color={action === 'Continue' ? Maple.white : Maple.navy}
                            />
                            <Type role="label" tone={action === 'Continue' ? 'onDark' : 'default'}>
                              {action}
                            </Type>
                          </Tap>
                        </View>
                      </View>
                    ) : (
                      <View key={sub.name} style={[st.phoneSubRow, i > 0 && st.rowRule]}>
                        <View style={st.subCell}>
                          <View style={[st.subIcon, { backgroundColor: iconBg }]}>
                            <Icon name={sub.icon} size={IconSize.inline} color={Maple.white} />
                          </View>
                          <View style={st.grow}>
                            <Type role="label">{sub.name}</Type>
                            <Type role="meta" lines={1}>
                              {sub.next}
                            </Type>
                          </View>
                          <Badge label={lvl} tone={tone} />
                        </View>
                        <View style={st.progCell}>
                          <Type role="label">{`${pct}%`}</Type>
                          <View style={st.barTrack}>
                            <View style={[st.barFill, { width: `${Math.max(4, pct)}%`, backgroundColor: barColor }]} />
                          </View>
                          <Tap
                            role="button"
                            label={`${action} ${sub.name}`}
                            onPress={openHub}
                            style={action === 'Continue' ? st.continueBtn : st.reviewBtn}>
                            <Type role="meta" tone={action === 'Continue' ? 'onDark' : 'default'}>
                              {action}
                            </Type>
                          </Tap>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>

            {/* My skills and exam readiness, moved here from the library page (Edwin, 25 Dec 2026) */}
            {skills ? <PlanReadiness skills={skills} wide={wide} onOpenTree={() => router.push({ pathname: '/learn/progress', params: { view: 'tree' } })} /> : null}
          </View>

          {/* RIGHT RAIL COLUMN (~34%) */}
          <View style={[st.rightCol, wide && st.rightColWide]}>
            {/* Card C: This Week's Focus */}
            <View style={st.card}>
              <View style={st.cardHead}>
                <View style={st.headIconSoft}>
                  <Icon name="calendar" size={IconSize.standard} color={Maple.blue} />
                </View>
                <View style={st.grow}>
                  <Type role="sectionTitle">This Week’s Focus</Type>
                  <Type role="meta">Key lessons and tasks for your plan.</Type>
                </View>
                <Badge label={`Week ${p.week} of ${p.weeks}`} tone="accent" />
              </View>

              <View style={st.focusList}>
                {p.focus.map((item) => (
                  <View key={item.id} style={st.focusRow}>
                    <Tap
                      role="checkbox"
                      selected={item.done}
                      label={item.text}
                      onPress={() => p.toggle(item.id)}
                      style={[st.checkCircle, item.done && st.checkCircleDone]}>
                      {item.done ? <Icon name="check" size={IconSize.inline - 3} color={Maple.white} /> : null}
                    </Tap>
                    <Tap
                      role="link"
                      label={`Open ${item.text}`}
                      onPress={() => p.go(item.href)}
                      style={st.grow}
                      hoverStyle={st.hoverSoft}>
                      <Type role="bodySecondary" style={item.done ? st.focusDone : undefined}>
                        {item.text}
                      </Type>
                    </Tap>
                  </View>
                ))}
              </View>
            </View>

            {/* Card D: Keep Going Celebratory Banner */}
            <View style={st.keepGoingWrap}>
              <LinearGradient
                colors={[Palette.blue100, Maple.blueSoft, Maple.white]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              <View style={st.keepGoingInner}>
                <View style={st.medalBadge}>
                  <Icon name="star" size={IconSize.feature} color={Maple.warning} />
                </View>
                <View style={st.grow}>
                  <Type role="cardTitle">{`Keep Going, ${firstName}!`}</Type>
                  <Type role="meta">
                    {topEvidenceNote ??
                      `You’ve completed ${doneFocusCount} of ${totalFocusCount} tasks this week. Stay consistent and finish strong!`}
                  </Type>
                </View>
                <View style={st.taskRingBox}>
                  <ProgressRing
                    value={doneFocusCount / totalFocusCount}
                    size={62}
                    stroke={6}
                    color={Maple.successText}
                    track={Maple.blueSelected}
                    label={false}
                  />
                  <View style={st.taskRingCenter} pointerEvents="none">
                    <Type role="label">{`${doneFocusCount}/${totalFocusCount}`}</Type>
                    <Type role="meta">Tasks</Type>
                  </View>
                </View>
              </View>
            </View>

            {/* Card E: How This Supports Your Goals */}
            <View style={st.card}>
              <View style={st.cardHead}>
                <View style={st.headIconSoft}>
                  <Icon name="target" size={IconSize.standard} color={Maple.blue} />
                </View>
                <View style={st.grow}>
                  <Type role="cardTitle">How This Supports Your Goals</Type>
                  <Type role="meta">{`You’re exploring ${careerTitle}. Here’s how this plan helps:`}</Type>
                </View>
              </View>

              <View style={st.supportBody}>
                <Tap
                  role="link"
                  label={`Explore ${careerTitle} career path`}
                  onPress={() => selectTab('career')}
                  style={st.careerTile}
                  hoverStyle={st.hoverSoft}>
                  <View style={st.careerIconCircle}>
                    <Icon name="heart" size={IconSize.section} color={Maple.blue} />
                  </View>
                  <Type role="label">{careerTitle}</Type>
                </Tap>

                <View style={st.bulletsCol}>
                  {SUPPORT_BULLETS.map((b) => (
                    <View key={b} style={st.bulletRow}>
                      <View style={st.bulletCheck}>
                        <Icon name="check" size={IconSize.inline - 4} color={Maple.successText} />
                      </View>
                      <Type role="meta" style={st.grow}>
                        {b}
                      </Type>
                    </View>
                  ))}
                </View>
              </View>
            </View>
          </View>
        </View>
      )}

      {/* Adjust Plan Sheet */}
      <Sheet visible={p.adjusting} title="Adjust your learning plan" onClose={() => p.setAdjusting(false)}>
        <View style={st.sheetBody}>
          <OptionGroup title="Goal" options={p.plan.goals} value={p.goal} onChange={p.setGoal} />
          <OptionGroup title="Target date" options={p.plan.targets} value={p.target} onChange={p.setTarget} />
          <OptionGroup
            title="Plan length"
            options={p.plan.lengths}
            value={p.weeks}
            onChange={p.setWeeks}
            label={(w) => `${w} weeks`}
          />
          <OptionGroup title="Learning style" options={p.plan.styles} value={p.style} onChange={p.setStyle} />
          <View style={st.sheetActions}>
            <Button label="Close" variant="secondary" size="compact" onPress={() => p.setAdjusting(false)} />
            <Button
              label="Save Plan"
              size="compact"
              onPress={p.save}
            />
          </View>
        </View>
      </Sheet>
    </Screen>
  );
}

function OptionGroup<T extends string | number>({
  title,
  options,
  value,
  onChange,
  label = String,
}: {
  title: string;
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  label?: (v: T) => string;
}) {
  return (
    <View style={st.optGroup}>
      <Type role="label">{title}</Type>
      <View style={st.optRow}>
        {options.map((o) => {
          const on = o === value;
          return (
            <Tap
              key={String(o)}
              role="radio"
              selected={on}
              label={label(o)}
              onPress={() => onChange(o)}
              style={[st.optChip, on && st.optChipOn]}
              hoverStyle={on ? undefined : st.hoverSoft}>
              <Type role="meta" tone={on ? 'onDark' : 'default'}>
                {label(o)}
              </Type>
            </Tap>
          );
        })}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  grow: { flex: 1, minWidth: 0, gap: 2 },
  headWords: { flexGrow: 1, flexShrink: 1, flexBasis: 180, minWidth: 180, gap: 2 },
  heroWrap: { gap: Space.sm },
  heroBanner: {
    borderRadius: Radii.panel,
    overflow: 'hidden',
    backgroundColor: Maple.navyDeep,
  },
  heroBannerWide: { minHeight: 204, paddingBottom: Space.xl },
  heroBannerPhone: { minHeight: 184, paddingBottom: Space.md },
  compactHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Space.sm,
    paddingVertical: Space.sm,
    paddingHorizontal: Space.md,
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.panel,
  },
  compactLeft: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, flex: 1, minWidth: 220 },
  compactGoldRule: { width: 4, height: 34, borderRadius: Radii.pill, backgroundColor: Maple.navy },
  compactRight: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  heroContent: {
    padding: Space.lg,
    gap: Space.md,
  },
  heroContentWide: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Space.xl,
    paddingTop: Space.lg,
  },
  heroLeft: { flex: 1, maxWidth: 430, gap: Space.xs },
  titleLockup: { flexDirection: 'row', alignItems: 'stretch', gap: Space.sm },
  goldRule: { width: 4, borderRadius: Radii.pill, backgroundColor: Palette.yellow400 },
  goldTitle: { color: Palette.yellow400 },
  heroSub: { maxWidth: 380 },
  mottoCol: { alignItems: 'flex-start', gap: 2, paddingLeft: Space.xl },
  achieveWrap: { gap: 2 },
  achieveBar: { height: 3, width: 68, borderRadius: Radii.pill, backgroundColor: Palette.yellow400 },
  quoteCard: {
    maxWidth: 230,
    padding: Space.md,
    borderRadius: Radii.card,
    backgroundColor: Overlay.tint0B1A3FA75,
    borderWidth: 1,
    borderColor: Maple.onBlueTint,
    gap: Space.xxs,
  },
  statStrip: { gap: Space.xs },
  statStripWide: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: Space.sm,
    marginTop: -Space.xl,
    paddingHorizontal: Space.sm,
  },
  statStripPairs: { flexWrap: 'wrap' },
  statHalf: { flexGrow: 1, flexShrink: 1, flexBasis: '45%' },
  statCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    paddingVertical: Space.sm,
    paddingHorizontal: Space.md,
    borderRadius: Radii.panel,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.white,
  },
  statGoal: { flex: 1.05, minWidth: 210 },
  statLevel: { flex: 0.95, minWidth: 190 },
  statCombined: { flexDirection: 'column', alignItems: 'stretch', gap: Space.sm },
  statCombinedWide: { flex: 1.75, flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingVertical: Space.xs },
  combinedPart: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingVertical: Space.xxs, borderRadius: Radii.control },
  statDivider: { width: 1, alignSelf: 'stretch', backgroundColor: Maple.border, marginVertical: Space.xs },
  statGreat: { flex: 1.05, minWidth: 220 },
  greatCard: { backgroundColor: Maple.warningSoft, borderColor: Palette.amber200 },
  statIconCircle: {
    width: Space.xxl,
    height: Space.xxl,
    borderRadius: Radii.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trophyBadge: {
    width: Space.xxl,
    height: Space.xxl,
    borderRadius: Radii.card,
    backgroundColor: Maple.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  blueText: { color: Maple.blueText },
  review: { fontWeight: '600' },
  tabStrip: {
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
  tabActive: { backgroundColor: Maple.navy },
  grid: { gap: Space.md },
  gridWide: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md },
  leftCol: { flex: 1.85, minWidth: 0, gap: Space.md },
  rightCol: { gap: Space.md },
  rightColWide: { flex: 1, minWidth: 320, maxWidth: 440 },
  card: {
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.panel,
    padding: Space.md,
    gap: Space.md,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.sm },
  headIconSoft: {
    width: Space.xxl,
    height: Space.xxl,
    borderRadius: Radii.card,
    backgroundColor: Maple.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planForRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  adjustBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.controlLarge,
    backgroundColor: Maple.blueSoft,
    borderWidth: 1,
    borderColor: Maple.blueLine,
  },
  journeyCanvas: {
    borderRadius: Radii.card,
    overflow: 'hidden',
    paddingHorizontal: Space.md,
    paddingTop: Space.md,
    paddingBottom: Space.sm,
    backgroundColor: Maple.blueSoft,
    borderWidth: 1,
    borderColor: Maple.border,
  },
  dashedLine: {
    position: 'absolute',
    left: Space.xxl,
    right: Space.xxl,
    top: 28,
    height: 2,
    borderTopWidth: 2,
    borderStyle: 'dashed',
    borderColor: Maple.blueLine,
  },
  phasesRow: { flexDirection: 'row', alignItems: 'stretch', gap: Space.sm },
  phasesStack: { flexDirection: 'column', gap: Space.md },
  phaseCard: {
    flex: 1,
    alignItems: 'center',
    paddingTop: Space.md,
    paddingBottom: Space.sm,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Overlay.whiteA96,
    gap: Space.xxs,
  },
  phaseCardDone: { borderColor: Maple.successText },
  phaseCardCurrent: { borderColor: Maple.blue },
  phaseDot: {
    marginTop: -Space.xl,
    marginBottom: Space.xxs,
    width: 28,
    height: 28,
    borderRadius: Radii.pill,
    backgroundColor: Maple.white,
    borderWidth: 2,
    borderColor: Maple.blueLine,
    alignItems: 'center',
    justifyContent: 'center',
  },
  phaseDotDone: { backgroundColor: Maple.successText, borderColor: Maple.successText },
  phaseDotCurrent: { backgroundColor: Maple.white, borderColor: Maple.blue },
  phaseTitleRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, width: '100%' },
  stylePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.controlLarge,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  tableHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    paddingBottom: Space.xs,
    borderBottomWidth: 1,
    borderBottomColor: Maple.border,
  },
  tableBody: { gap: 0 },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    paddingVertical: Space.sm,
  },
  rowRule: { borderTopWidth: 1, borderTopColor: Maple.border },
  colSubject: { flex: 1.15, minWidth: 128 },
  colLevel: { flex: 0.72, minWidth: 88 },
  colProgress: { flex: 1.1, minWidth: 132 },
  colFocus: { flex: 1.75, minWidth: 160 },
  colAction: { width: 108, alignItems: 'flex-end' },
  subCell: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, borderRadius: Radii.control },
  subIcon: {
    width: Space.xl,
    height: Space.xl,
    borderRadius: Radii.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progCell: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  barTrack: {
    flex: 1,
    height: 7,
    borderRadius: Radii.pill,
    backgroundColor: Maple.blueSoft,
    overflow: 'hidden',
  },
  barFill: { height: 7, borderRadius: Radii.pill },
  continueBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Space.xxs,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.controlLarge,
    backgroundColor: Maple.navy,
    minWidth: 96,
  },
  continueHover: { backgroundColor: Maple.blue },
  reviewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Space.xxs,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.controlLarge,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.white,
    minWidth: 96,
  },
  phoneSubRow: { gap: Space.xs, paddingVertical: Space.sm },
  emptySubjects: { alignItems: 'flex-start', gap: Space.sm, paddingVertical: Space.sm },
  focusList: { gap: Space.sm },
  focusRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  checkCircle: {
    width: 22,
    height: 22,
    borderRadius: Radii.pill,
    borderWidth: 2,
    borderColor: Maple.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Maple.white,
  },
  checkCircleDone: { backgroundColor: Maple.successText, borderColor: Maple.successText },
  focusDone: { textDecorationLine: 'line-through', color: Maple.secondary },
  keepGoingWrap: {
    borderRadius: Radii.panel,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Maple.border,
  },
  keepGoingInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    padding: Space.md,
  },
  medalBadge: {
    width: 48,
    height: 48,
    borderRadius: Radii.pill,
    backgroundColor: Maple.warningSoft,
    borderWidth: 2,
    borderColor: Palette.amber200,
    alignItems: 'center',
    justifyContent: 'center',
  },
  supportBody: { flexDirection: 'row', alignItems: 'stretch', gap: Space.sm, flexWrap: 'wrap' },
  careerTile: {
    width: 96,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Space.xs,
    padding: Space.sm,
    borderRadius: Radii.card,
    backgroundColor: Maple.blueSoft,
    borderWidth: 1,
    borderColor: Maple.border,
  },
  careerIconCircle: {
    width: Space.xxl,
    height: Space.xxl,
    borderRadius: Radii.pill,
    backgroundColor: Maple.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bulletsCol: { flex: 1, minWidth: 180, gap: Space.xs, justifyContent: 'center' },
  bulletRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.xs },
  bulletCheck: {
    width: 18,
    height: 18,
    borderRadius: Radii.pill,
    backgroundColor: Maple.successSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  sheetBody: { gap: Space.md },
  optGroup: { gap: Space.xs },
  optRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  optChip: {
    paddingVertical: Space.xs,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.controlLarge,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  optChipOn: { backgroundColor: Maple.navy, borderColor: Maple.navy },
  sheetActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Space.xs },
  taskRingBox: { width: 62, height: 62, alignItems: 'center', justifyContent: 'center' },
  taskRingCenter: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  hoverSoft: { backgroundColor: Maple.blueSoft },
  hoverWarm: { backgroundColor: Palette.amber200 },
});
