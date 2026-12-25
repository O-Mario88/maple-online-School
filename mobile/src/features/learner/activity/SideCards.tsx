/** The cards beside the work: progress, what the learner will learn, their teacher and their study squad. */
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Sheet } from '@/components/ui/Sheet';
import { Maple, Space, TypeScale } from '@/constants/maple';

import { type ActivityView, partTimeline, stepProgress } from './activity-page';
import { ui } from './page-style';
import { Done, Face, FaceStack, LinkButton, PageButton, PageCard, Ring } from './parts';
import type { ActivityPageState } from './useActivityPage';

const RING = 96;
const RING_LINE = 9;

/** How far through the four steps the learner is, and whether the draft is kept. */
export function ProgressCard({ s }: { s: ActivityPageState }) {
  const { view, draft, saved } = s;
  const progress = stepProgress(view.steps.map((st) => st.key), draft.step);
  const step = view.steps.find((st) => st.key === draft.step);
  const kept = saved || view.savedAt !== null;
  // Words Maple does not have yet are not called saved, and are said to be on the device only once it has them.
  const [icon, tone, says] = s.unsaved ? (['clock', Maple.secondary, s.onDevice ? 'Saved on this device' : 'Not saved yet'] as const) : (['cloud', Maple.success, 'Draft saved'] as const);
  return (
    <PageCard title="Activity progress">
      <View style={styles.progress}>
        <Ring percent={view.partOneIn ? 100 : progress.percent} size={RING} line={RING_LINE} says={`${view.partOneIn ? 100 : progress.percent} percent of the steps`} />
        <View style={styles.rule} />
        <View style={[ui.grow, ui.stackTight]}>
          <Text style={ui.text}>{view.partOneIn ? 'All steps' : `Step ${progress.number} of ${progress.total}`}</Text>
          <Text style={ui.title}>{view.partOneIn ? 'Submitted' : (step?.label ?? '')}</Text>
          {(!view.partOneIn && kept) || s.unsaved ? (
            <View style={ui.row}>
              <Icon name={icon} size={20} color={tone} />
              <Text style={[styles.saved, s.unsaved && styles.onDevice]}>{says}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </PageCard>
  );
}

const TIMELINE_DOT = 22;
const TIMELINE_CORE = 8;

/** Beside Part 2: where the two parts and the result stand. */
export function TimelineCard({ view }: { view: ActivityView }) {
  const rows = partTimeline(view);
  return (
    <PageCard title="Activity progress">
      <View>
        {rows.map((row, i) => (
          <View key={row.label} style={styles.timeRow}>
            <View style={styles.timeMark}>
              {row.state === 'done' ? (
                <Done size={TIMELINE_DOT} />
              ) : row.state === 'current' ? (
                <View style={styles.timeNow}>
                  <View style={styles.timeNowCore} />
                </View>
              ) : (
                <Icon name="lock" size={18} color={Maple.secondary} />
              )}
              {i < rows.length - 1 ? <View style={styles.timeRail} /> : null}
            </View>
            <Text style={[row.state === 'current' ? ui.strong : ui.text, row.state === 'locked' && styles.timeQuiet, styles.timeText]}>{`${row.label} · ${row.text}`}</Text>
          </View>
        ))}
      </View>
    </PageCard>
  );
}

/** "What you'll learn", with the marking guide a tap away. */
export function OutcomesCard({ view }: { view: ActivityView }) {
  const [guide, setGuide] = useState(false);
  if (view.outcomes.length === 0 && view.criteria.length === 0) return null;
  return (
    <PageCard title="What you’ll learn" icon="target">
      {view.outcomes.map((o) => (
        <View key={o} style={ui.row}>
          <Done />
          <Text style={[ui.text, ui.grow]}>{o}</Text>
        </View>
      ))}
      {view.criteria.length > 0 ? (
        <View style={[ui.line, styles.guideLink]}>
          <LinkButton label="View marking guide" onPress={() => setGuide(true)} />
        </View>
      ) : null}
      <Sheet visible={guide} title="Marking guide" onClose={() => setGuide(false)}>
        <Text style={ui.text}>Your teacher marks each of these. Check your work against them before you submit.</Text>
        {view.criteria.map((c) => (
          <View key={c.name} style={[ui.line, styles.criterion]}>
            <View style={ui.between}>
              <Text style={[ui.label, ui.grow]}>{c.name}</Text>
              {c.marks !== null ? <Text style={ui.quiet}>{`${c.marks} ${c.marks === 1 ? 'mark' : 'marks'}`}</Text> : null}
            </View>
            {c.look ? <Text style={ui.text}>{c.look}</Text> : null}
          </View>
        ))}
      </Sheet>
    </PageCard>
  );
}

interface TeacherCardProps {
  readonly s: ActivityPageState;
  readonly title?: string;
  /** The teacher's words under their name: their feedback or their guidance. */
  readonly words?: string;
  /** Feedback keeps the teacher's subject under their name; guidance puts the words there instead. */
  readonly showRole?: boolean;
}

export function TeacherCard({ s, title = 'Your teacher', words, showRole = true }: TeacherCardProps) {
  const teacher = s.view.teacher;
  if (!teacher) return null;
  const href = s.actions.teacherHref;
  const ask = href ? <PageButton label="Ask teacher" icon="chatBubble" look="quiet" onPress={() => router.push(href as never)} /> : null;
  return (
    <PageCard title={title} icon={words ? 'chatBubble' : 'people'}>
      <View style={[ui.row, styles.teacher, words ? styles.teacherTop : styles.teacherWrap]}>
        <Face face={teacher.face} name={teacher.name} size={words ? 64 : 76} square={!words} />
        <View style={[ui.stackTight, styles.teacherText]}>
          <Text style={ui.title}>{teacher.name}</Text>
          {words && !showRole ? null : <Text style={ui.text}>{teacher.role}</Text>}
          {words && !showRole ? <Text style={styles.words}>{words}</Text> : null}
        </View>
        {words ? null : ask}
      </View>
      {words && showRole ? <Text style={styles.words}>{words}</Text> : null}
      {words && ask ? <View style={styles.askRow}>{ask}</View> : null}
    </PageCard>
  );
}

/** The learner's study squad for this topic; its discussion opens at the teacher's release point. */
export function SquadCard({ s }: { s: ActivityPageState }) {
  const { view } = s;
  const squad = view.squad;
  if (!squad) return null;
  const closed = view.discussion?.closed ?? '';
  return (
    <PageCard title="Study Squad" icon="people">
      <View style={[ui.row, styles.squad]}>
        <FaceStack faces={squad.faces.slice(0, 3)} size={44} />
        <View style={[ui.grow, ui.wrap, styles.squadRest]}>
          <View style={[ui.grow, ui.stackTight, styles.squadText]}>
            <Text style={ui.label}>{squad.name}</Text>
            {closed ? (
              <View style={ui.row}>
                <Icon name="lock" size={16} color={Maple.secondary} />
                <Text style={[ui.quiet, ui.grow]}>{closed}</Text>
              </View>
            ) : (
              <Text style={ui.quiet}>{`${squad.members} ${squad.members === 1 ? 'member' : 'members'}${squad.optional ? ' · Optional' : ''}`}</Text>
            )}
          </View>
          {closed ? null : <PageButton label="Open discussion" icon="chatBubble" look="quiet" onPress={() => s.setTab('discussion')} />}
        </View>
      </View>
    </PageCard>
  );
}

const styles = StyleSheet.create({
  progress: { flexDirection: 'row', alignItems: 'center', gap: Space.lg },
  rule: { width: 1, alignSelf: 'stretch', backgroundColor: Maple.border },
  saved: { ...TypeScale.label, color: Maple.successText },
  onDevice: { color: Maple.secondary },
  timeRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm, minHeight: 40 },
  timeMark: { width: 24, alignItems: 'center' },
  timeRail: { width: 2, flex: 1, minHeight: 12, backgroundColor: Maple.borderStrong },
  timeNow: { width: TIMELINE_DOT, height: TIMELINE_DOT, borderRadius: TIMELINE_DOT / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.navy },
  timeNowCore: { width: TIMELINE_CORE, height: TIMELINE_CORE, borderRadius: TIMELINE_CORE / 2, backgroundColor: Maple.white },
  timeText: { flex: 1, paddingTop: 1 },
  timeQuiet: { color: Maple.secondary },
  guideLink: { paddingTop: Space.sm },
  criterion: { gap: Space.xxs, paddingTop: Space.sm },
  teacher: { gap: Space.md },
  words: { ...TypeScale.bodySecondary, color: Maple.navy },
  askRow: { alignItems: 'center' },
  // On the smallest phones the button would run past the card, so the faces take a line of their own.
  squad: { gap: Space.md, flexWrap: 'wrap' },
  squadRest: { rowGap: Space.sm, columnGap: Space.sm, minWidth: 180 },
  squadText: { flexBasis: 130 },
  teacherTop: { alignItems: 'flex-start' },
  teacherWrap: { flexWrap: 'wrap' },
  // The phone apps squeeze this before they move the button below it, so it keeps room for the subject's name.
  teacherText: { flexGrow: 1, flexShrink: 1, flexBasis: 130, minWidth: 130 },
});
