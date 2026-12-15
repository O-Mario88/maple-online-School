/**
 * My Personalized Learning Plan (/learn/plan):
 * Pixel-faithful executive redesign matching the approved reference screenshot, aligned with
 * Maple's global navbar (PAGE_MAX_WIDTH + PAGE_GUTTER) and backed by the live Go API
 * (useSubjectLibrary, useLearnerProgress, useAssignments, useLessons, useMe) on real builds
 * and Uganda NCDC curriculum data on design preview builds.
 *
 * Includes the integrated "My Skill Tree & Progress" tab uniting the learner's study plan,
 * interactive Skill Tree, and Uganda NCDC competency progress in one place.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { type Href, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Badge, Button, Screen, Tap, Type, useShell } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Overlay, Palette } from '@/constants/palette';
import { CareerPathPanel } from '@/features/learner/careers/CareerPath';
import { ProgressRing } from '@/features/learner/exam/ExamNav';
import type { VideoLessonItem } from '@/features/learner/lessons/videoLessons';
import { levelLabel } from '@/features/learner/subjects/subject-library';
import { subjectHrefFor } from '@/features/learner/subjects/subject-nav';
import { subjectLook } from '@/features/learner/subjects/SubjectParts';
import { useSubjectLibrary } from '@/features/learner/subjects/subjects-api';
import { useMe } from '@/lib/auth/auth-context';
import { useLearnerProgress } from '@/lib/curriculum/progress-queries';
import type { IconName } from '@/lib/icons';
import { useAssignments, useGrades, useSubmissions } from '@/lib/learning/queries';
import { studentWork } from '@/lib/learning/work';
import { useLearnerMastery } from '@/lib/mastery/queries';
import { mockData } from '@/lib/mock';
import { toast } from '@/lib/toast';
import type { MockData } from '@/mock';

import {
  levelFor,
  overallProgress,
  type PlanTab,
  planTabFromLink,
  phaseStatus,
  planStatus,
  scalePhases,
  subjectAction,
  type SubjectLevel,
} from './plan';
import { GoalsTab } from './PlanGoals';
import { PlanProgressTab } from './PlanProgressTab';
import { RecsTab } from './PlanRecs';
import { ScheduleTab } from './PlanSchedule';
import { SubjectsTab } from './PlanSubjects';
import { usePlan } from './PlanViews';

type Plan = MockData['learner']['learnerPlan'];

const HERO_ART = require('@/assets/images/plan-hero-banner.jpg') as number;
const JOURNEY_ART = require('@/assets/images/plan-journey-mountains.jpg') as number;

const PLAN_TAB_DEFS: readonly { key: PlanTab; label: string; icon: IconName }[] = [
  { key: 'plan', label: 'My Plan', icon: 'layers' },
  { key: 'progress', label: 'My Skill Tree & Progress', icon: 'chart' },
  { key: 'career', label: 'Career Path', icon: 'map' },
  { key: 'subject', label: 'By Subject', icon: 'grid' },
  { key: 'schedule', label: 'Study Schedule', icon: 'calendar' },
  { key: 'goals', label: 'Goals & Milestones', icon: 'flag' },
  { key: 'recs', label: 'Recommendations', icon: 'bulb' },
];

const LEVEL_TONE: Readonly<Record<SubjectLevel, 'accent' | 'good' | 'warning'>> = {
  Strong: 'accent',
  Good: 'good',
  Developing: 'warning',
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

/**
 * Resolves plan data from either the live Go API (real builds on :8098) or the Uganda NCDC
 * sample plan (design preview builds on :8081), preserving one exact visual layout on both.
 */
function useResolvedPlan(): LiveDerivedPlan {
  const mock = useMemo(() => mockData(), []);
  const me = useMe();
  const subjectsQuery = useSubjectLibrary();
  const progressQuery = useLearnerProgress();
  const assignmentsQuery = useAssignments();
  const submissionsQuery = useSubmissions();
  const gradesQuery = useGrades();

  return useMemo(() => {
    const rawName = me.data?.full_name || mock?.learner.learnerHome.name || 'Daniel Okello';
    const firstName = rawName.trim().split(/\s+/)[0] || 'Daniel';

    if (mock) {
      return {
        plan: mock.learner.learnerPlan,
        lessons: mock.learner.videoHub.lessons,
        firstName,
        careerTitle: 'Nurse',
      };
    }

    const lib = subjectsQuery.data;
    const prog = progressQuery.data;
    const firstLevel = lib?.context.levels[0];
    const levelText = firstLevel
      ? `${levelLabel(firstLevel.name)} · ${lib?.context.curriculum || 'Uganda NCDC'}`
      : 'Uganda NCDC Curriculum';
    const goalText = firstLevel?.board === 'uneb-ple'
      ? 'UNEB PLE (Primary)'
      : firstLevel?.board === 'uneb-uace'
        ? 'UNEB UACE (Advanced)'
        : 'UNEB UCE (Lower Secondary)';

    const subjectRows: Plan['subjects'] = (prog?.subjects ?? []).map((s) => {
      const look = subjectLook(s.subject.name);
      const cov = s.coverage.of > 0 ? s.coverage.done / s.coverage.of : 0;
      const out = s.outcomes.of > 0 ? s.outcomes.demonstrating / s.outcomes.of : cov;
      const pct = Math.max(cov, out);
      return {
        name: s.subject.name,
        icon: look.icon,
        tint: SUBJECT_TILE_BG[s.subject.name] ?? Maple.blue,
        progress: Number.isFinite(pct) ? pct : 0,
        next: `${s.subject.level.name} · ${s.coverage.done}/${s.coverage.of} covered`,
      };
    });

    const pendingWork = studentWork(
      assignmentsQuery.data ?? [],
      submissionsQuery.data ?? [],
      gradesQuery.data ?? [],
    ).filter((w) => w.state === 'todo');

    const focusItems: Plan['focus'] = [
      ...(prog?.to_do ?? []).slice(0, 3).map((t) => ({
        id: `todo-${t.activity_id}`,
        text: `${t.subject_name} · ${t.title}`,
        done: false,
        href: subjectHrefFor(t.subject_name, { tab: t.kind === 'project' ? 'projects' : 'projects' }),
      })),
      ...pendingWork.slice(0, 2).map((w) => ({
        id: `asg-${w.assessmentId}`,
        text: `Assignment · ${w.title}`,
        done: false,
        href: { pathname: '/learn/assignments/[id]', params: { id: String(w.assessmentId) } } as Href,
      })),
    ];

    const livePlan: Plan = {
      hero: HERO_ART,
      goal: goalText,
      goals: ['UNEB UCE (Lower Secondary)', 'UNEB UACE (S5–S6)', 'UNEB PLE (Primary 7)', 'S5–S6 STEM Combination (PCM/PCB)'],
      level: levelText,
      target: 'Oct 2027',
      targets: ['Mar 2027', 'Jul 2027', 'Oct 2027', 'Nov 2027'],
      week: 7,
      weeks: 24,
      lengths: [12, 24, 36],
      style: 'Visual + Practice',
      styles: ['Visual + Practice', 'Reading + Practice', 'Listening + Practice', 'Practice first'],
      phases: [
        { title: 'NCDC Topic Foundations', from: 1, to: 6, about: 'Master core syllabus topics and Foundation exercises.' },
        { title: 'Activities of Integration & Labs', from: 7, to: 12, about: 'Apply concepts in real-life AoI tasks and practicals.' },
        { title: 'UNEB Construct Practice', from: 13, to: 20, about: 'Attempt UNEB construct papers and Applied questions.' },
        { title: 'Final Exam Readiness', from: 21, to: 24, about: 'Close remaining outcome gaps across every subject.' },
      ],
      goalNote: 'Follow Uganda NCDC 40-minute weekly periods, finish Activities of Integration, and master every syllabus outcome.',
      focus:
        focusItems.length > 0
          ? focusItems
          : [
              { id: 'live-f1', text: 'Open your Subject Library and continue your next topic', done: false, href: '/learn/subjects' as Href },
              { id: 'live-f2', text: 'Review your NCDC outcomes in My Skill Tree & Progress', done: false, href: '/learn/progress' as Href },
            ],
      subjects: subjectRows,
      recommended: [],
      schedule: [
        { day: 'Mon', items: ['40 min · Core Subject Period 1', '40 min · Practice Exercises'] },
        { day: 'Tue', items: ['40 min · Core Subject Period 2', '40 min · Class Notes Review'] },
        { day: 'Wed', items: ['40 min · Live Class', '40 min · Activity of Integration'] },
        { day: 'Thu', items: ['40 min · Past Paper Questions', '40 min · Topic Revision'] },
        { day: 'Fri', items: ['40 min · Assignments & Feedback', '40 min · Weekly Check-in'] },
      ],
      milestones: [
        { id: 'lm1', title: 'Complete Term 1 Topic Foundations', week: 6, done: true, progress: 1 },
        { id: 'lm2', title: 'Hand in Activities of Integration across core subjects', week: 12, done: false, progress: 0.5 },
        { id: 'lm3', title: 'Complete 3 timed UNEB practice papers', week: 20, done: false, progress: 0 },
      ],
      sessions: [],
      tips: [],
      picks: {},
      addable: ['ICT', 'Geography', 'History', 'Agriculture', 'Entrepreneurship'],
    };

    return { plan: livePlan, lessons: [], firstName, careerTitle: 'Healthcare & STEM' };
  }, [mock, me.data, subjectsQuery.data, progressQuery.data, assignmentsQuery.data, submissionsQuery.data, gradesQuery.data]);
}

export function PersonalizedPlanScreen({ startTab }: { startTab?: string }) {
  const { wide } = useShell();
  const { plan, lessons, firstName, careerTitle } = useResolvedPlan();
  const mastery = useLearnerMastery();
  const p = usePlan(plan, lessons, startTab);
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
  const doneFocusCount = p.focus.filter((f) => f.done).length;
  const totalFocusCount = Math.max(1, p.focus.length);
  const phases = scalePhases(plan.phases, plan.weeks, p.weeks);

  const isOverview = p.tab === 'plan';

  return (
    <Screen width="wide">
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
                    <Type role={wide ? 'displayTitle' : 'pageTitle'} tone="onDark">
                      My Personalized
                    </Type>
                    <Text style={[wide ? TypeScale.displayTitle : TypeScale.pageTitle, st.goldTitle]}>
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
          <View style={[st.statStrip, wide && st.statStripWide]}>
            {/* Card 1: My Goal */}
            <Tap
              role="button"
              label={`My Goal: ${p.goal}. Edit`}
              onPress={() => p.setAdjusting(true)}
              style={[st.statCard, wide && st.statGoal]}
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
            <View style={[st.statCard, wide && st.statLevel]}>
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
            <View style={[st.statCard, st.statCombined, wide && st.statCombinedWide]}>
              <Tap
                role="button"
                label={`Target Date: ${p.target}. Edit`}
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
                label={`Overall Progress ${overall}%, ${status}. Open My Skill Tree and Progress`}
                onPress={() => selectTab('progress')}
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
                  <Badge label={status} tone={status === 'Behind' ? 'warning' : 'good'} />
                </View>
                <Icon name="chevronRight" size={IconSize.inline} color={Maple.navy} />
              </Tap>
            </View>

            {/* Card 4: You're Doing Great! Golden Celebration Card */}
            <Tap
              role="button"
              label={`You're Doing Great! ${overall}% closer to your goal`}
              onPress={() => selectTab('progress')}
              style={[st.statCard, st.greatCard, wide && st.statGreat]}
              hoverStyle={st.hoverWarm}>
              <View style={st.trophyBadge}>
                <Icon name="trophy" size={IconSize.standard} color={Maple.warning} />
              </View>
              <View style={st.grow}>
                <Type role="label">You’re Doing Great!</Type>
                <Type role="meta" lines={2}>
                  {`Keep your momentum. You’re ${overall}% closer to your goal.`}
                </Type>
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
            <Badge label={`${overall}% · ${status}`} tone={status === 'Behind' ? 'warning' : 'good'} />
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

      {/* 2. HORIZONTAL NAVIGATION TAB BAR (with My Skill Tree & Progress) */}
      <View style={st.tabStrip}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.tabList}>
          {PLAN_TAB_DEFS.map((t) => {
            const on = p.tab === t.key;
            return (
              <Tap
                key={t.key}
                role="tab"
                selected={on}
                label={t.label}
                onPress={() => selectTab(t.key)}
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
      {p.tab === 'progress' ? (
        <PlanProgressTab phone={!wide} />
      ) : p.tab === 'career' ? (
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
                <View style={st.grow}>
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
                    const lvl = levelFor(sub.progress);
                    const tone = LEVEL_TONE[lvl];
                    const action = subjectAction(sub.progress);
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
              onPress={() => {
                p.setAdjusting(false);
                toast('Your personalized learning plan is updated.');
              }}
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
    borderColor: Maple.blueSelected,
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
    borderColor: Maple.blueSelected,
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
    borderColor: Maple.blueSelected,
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
