/**
 * The lesson page's panels and side cards: About this lesson with its objectives, Lesson Details, the
 * chapters, transcript and notes tabs, Your Progress, Continue Learning and the Quick Check. Each draws
 * only what the page has.
 */
import { router } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, Banner, Button, Chip, ChipRow, Tap, Type } from '@/components/ui';
import { IconSize, Maple, Radii, Space } from '@/constants/maple';
import { ProgressRing } from '@/features/learner/exam/ExamNav';
import type { IconName } from '@/lib/icons';

import { toast } from '@/lib/toast';

import type { LessonActivity, LessonCheck, LessonExercise, LessonFact, LessonInCourse, LessonMark, LessonMoment, LessonNext, LessonStep } from './lesson-data';

/** The progress ring, on its card and in the phone's summary. */
const RING = { size: 60, stroke: 6, label: 14 } as const;
const THUMB_WIDTH = 120;

/** A white panel with a soft border, the design's card. */
export function Panel({ children, tint = false }: { children: ReactNode; tint?: boolean }) {
  return <View style={[styles.panel, tint && styles.panelTint]}>{children}</View>;
}

export function PanelTitle({ icon, title }: { icon: IconName; title: string }) {
  return (
    <View style={styles.panelTitle}>
      <Icon name={icon} size={IconSize.section} color={Maple.blue} />
      <Type role="sectionTitle">{title}</Type>
    </View>
  );
}

/** About this lesson: its summary and its learning objectives. */
export function About({ summary, objectives }: { summary: string | null; objectives: readonly string[] }) {
  if (!summary && objectives.length === 0) return null;
  return (
    <View style={styles.about}>
      <Type role="sectionTitle">About this lesson</Type>
      {summary ? <Type role="bodySecondary">{summary}</Type> : null}
      {objectives.length > 0 ? (
        <View style={styles.objectives}>
          <View style={styles.panelTitle}>
            <Icon name="target" size={IconSize.standard} color={Maple.blue} />
            <Type role="cardTitle">Learning Objectives</Type>
          </View>
          {objectives.map((o) => (
            <View key={o} style={styles.objective}>
              <Icon name="check" size={IconSize.inline} color={Maple.success} />
              <View style={styles.flex}>
                <Type role="bodySecondary" tone="default">
                  {o}
                </Type>
              </View>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** Lesson Details: subject, topic, level, duration and last updated, where known. Alone, they stand side by side on a card of their own. */
export function Facts({ facts, alone = false }: { facts: readonly LessonFact[]; alone?: boolean }) {
  if (alone) {
    return (
      <Panel>
        <PanelTitle icon="info" title="Lesson Details" />
        <View style={styles.factsRow}>
          {facts.map((f) => (
            <View key={f.label} style={styles.factAlone}>
              <Type role="meta">{f.label}</Type>
              <Type role="label">{f.value}</Type>
            </View>
          ))}
        </View>
      </Panel>
    );
  }
  return (
    <View style={styles.facts}>
      <View style={styles.panelTitle}>
        <Icon name="info" size={IconSize.standard} color={Maple.blue} />
        <Type role="cardTitle">Lesson Details</Type>
      </View>
      {facts.map((f) => (
        <View key={f.label} style={styles.fact}>
          <Icon name={f.icon} size={IconSize.inline} color={Maple.blue} />
          <View style={styles.flex}>
            <Type role="label">{f.label}</Type>
          </View>
          <Type role="meta" tone="default">
            {f.value}
          </Type>
        </View>
      ))}
    </View>
  );
}

/** Chapters (numbered parts) or transcript lines; a tap moves the sample video there. */
export function Moments({ items, numbered, onJump }: { items: readonly LessonMoment[]; numbered: boolean; onJump: (at: string) => void }) {
  return (
    <Panel>
      {items.map((m, i) => (
        <Tap key={m.at} onPress={() => onJump(m.at)} label={`Jump to ${m.at}, ${m.text}`} style={styles.moment} hoverStyle={styles.momentHover}>
          <Type role="label" tone="muted">
            {m.at}
          </Type>
          <View style={styles.flex}>
            <Type role={numbered ? 'cardTitle' : 'bodySecondary'} tone="default">
              {m.text}
            </Type>
            {numbered ? <Type role="meta">{`Part ${i + 1}`}</Type> : null}
          </View>
          <Icon name="play" size={IconSize.inline} color={Maple.blue} />
        </Tap>
      ))}
    </Panel>
  );
}

/** The teacher's notes, a paragraph each. */
export function Notes({ notes }: { notes: readonly string[] }) {
  return (
    <Panel>
      <PanelTitle icon="notes" title="Key notes" />
      {notes.map((n) => (
        <View key={n} style={styles.objective}>
          <View style={styles.bullet} />
          <View style={styles.flex}>
            <Type role="body">{n}</Type>
          </View>
        </View>
      ))}
    </Panel>
  );
}

/** The exercise that follows the lesson (or the few there are), each opened with a tap. */
export function Exercises({ items }: { items: readonly LessonExercise[] }) {
  return (
    <Panel>
      <PanelTitle icon="edit" title={items.length === 1 ? 'Exercise' : 'Exercises'} />
      {items.map((e) => (
        <Tap key={e.id} role="link" onPress={() => router.push(e.href)} style={styles.exercise} hoverStyle={styles.momentHover}>
          <View style={styles.flex}>
            <Type role="cardTitle">{e.title}</Type>
            <Type role="meta">{e.detail}</Type>
          </View>
          <Badge label={e.standing} tone={e.tried ? 'good' : 'neutral'} />
          <Icon name="chevronRight" size={IconSize.standard} color={Maple.navy} />
        </Tap>
      ))}
    </Panel>
  );
}

/** Your Progress: the share of the lesson's activities done, with the list (or, compact, a summary). */
export function Progress({ items, compact = false }: { items: readonly LessonActivity[]; compact?: boolean }) {
  const done = items.filter((a) => a.done).length;
  const share = items.length > 0 ? done / items.length : 0;
  return (
    <Panel tint={compact}>
      <View style={styles.progressHead}>
        <ProgressRing value={share} size={RING.size} stroke={RING.stroke} labelSize={RING.label} />
        <View style={styles.flex}>
          <Type role="sectionTitle">Your Progress</Type>
          <Type role="bodySecondary">{`${done} of ${items.length} activities completed`}</Type>
        </View>
      </View>
      {compact
        ? null
        : items.map((a) => (
            <View key={a.label} style={styles.activity} accessible accessibilityLabel={`${a.label}, ${a.done ? 'done' : 'not done yet'}`}>
              <View style={[styles.tick, a.done ? styles.tickDone : styles.tickTodo]}>{a.done ? <Icon name="check" size={IconSize.inline} color={Maple.white} /> : null}</View>
              <Type role="body">{a.label}</Type>
            </View>
          ))}
    </Panel>
  );
}

/** In this course: where the lesson is in it, and the lessons before and after. */
export function InCourse({ course }: { course: LessonInCourse }) {
  const go = (step: LessonStep | null) => () => (step ? router.push(step.href) : undefined);
  return (
    <Panel>
      <View style={styles.place}>
        <Type role="cardTitle">In this course</Type>
        <Type role="meta">{`Lesson ${course.n} of ${course.of} · ${course.title}`}</Type>
      </View>
      <View style={styles.steps}>
        <View style={styles.flex}>
          <Button label="‹ Previous" accessibilityLabel={course.previous ? `Previous: ${course.previous.title}` : 'Previous'} variant="secondary" disabled={!course.previous} onPress={go(course.previous)} />
        </View>
        <View style={styles.flex}>
          <Button label="Next ›" accessibilityLabel={course.next ? `Next: ${course.next.title}` : 'Next'} disabled={!course.next} onPress={go(course.next)} />
        </View>
      </View>
      <Type role="meta">{course.next ? `Next: ${course.next.title}` : 'This is the last lesson of the course.'}</Type>
    </Panel>
  );
}

/** Continue Learning: the class's next lesson, opened with a tap. */
export function Continue({ next }: { next: LessonNext }) {
  return (
    <Tap onPress={() => router.push(next.href)} style={styles.panel} hoverStyle={styles.panelHover}>
      <View style={styles.panelTitle}>
        <Icon name="play" size={IconSize.section} color={Maple.blue} />
        <View style={styles.flex}>
          <Type role="sectionTitle">Continue Learning</Type>
        </View>
        <Icon name="chevronRight" size={IconSize.standard} color={Maple.navy} />
      </View>
      <View style={styles.next}>
        <View style={styles.thumb}>
          <View style={styles.thumbPlay}>
            <Icon name="playFill" size={IconSize.inline} color={Maple.navy} />
          </View>
          {next.length ? (
            <View style={styles.thumbLength}>
              <Type role="meta" tone="onDark">
                {next.length}
              </Type>
            </View>
          ) : null}
        </View>
        <View style={styles.flex}>
          <Type role="cardTitle">{next.title}</Type>
          <Type role="meta" tone="default">
            {next.detail}
          </Type>
        </View>
      </View>
    </Tap>
  );
}

/** How a pick is marked in a sample build: against the sample's answer. */
function markHere(check: LessonCheck, choice: number): LessonMark {
  const correct = choice === check.answer;
  return { choice, correct, note: (correct ? check.right : check.wrong) ?? '' };
}

/** The Quick Check: one question; picking an answer says whether it is right (in a real build, the API marks it and keeps it). */
export function QuickCheck({ check, title = 'Quick Check', mark }: { check: LessonCheck; title?: string; mark?: (choice: number) => Promise<LessonMark> }) {
  const [result, setResult] = useState<LessonMark | null>(check.mine ?? null);
  const [busy, setBusy] = useState(false);
  const pick = (choice: number) => {
    if (busy) return;
    if (!mark) {
      setResult(markHere(check, choice));
      return;
    }
    setBusy(true);
    mark(choice)
      .then(setResult)
      .catch(() => toast("Couldn't check that answer. Please try again."))
      .finally(() => setBusy(false));
  };
  return (
    <Panel>
      <PanelTitle icon="clipboard" title={title} />
      <View style={styles.checkBox}>
        <Type role="body">{check.question}</Type>
        <ChipRow>
          {check.options.map((opt, i) => (
            <Chip key={opt} label={opt} selected={result?.choice === i} onPress={() => pick(i)} />
          ))}
        </ChipRow>
      </View>
      {result == null ? null : result.correct ? <Banner tone="good" title="Correct" body={result.note} /> : <Banner tone="warning" title="Not quite" body={result.note} />}
    </Panel>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  panel: { backgroundColor: Maple.surface, borderRadius: Radii.panel, borderWidth: 1, borderColor: Maple.border, padding: Space.lg, gap: Space.md },
  panelTint: { backgroundColor: Maple.subtle },
  panelHover: { borderColor: Maple.blueLine },
  panelTitle: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  about: { flex: 1, minWidth: 0, gap: Space.sm },
  objectives: { backgroundColor: Maple.blueSoft, borderRadius: Radii.card, padding: Space.lg, gap: Space.sm, marginTop: Space.xs },
  objective: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm },
  bullet: { width: Space.xs, height: Space.xs, borderRadius: Radii.pill, backgroundColor: Maple.blue, marginTop: Space.xs },
  facts: { backgroundColor: Maple.subtle, borderRadius: Radii.card, padding: Space.lg, gap: Space.sm },
  factsRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Space.xl, rowGap: Space.sm },
  factAlone: { flexGrow: 1, flexShrink: 0, minWidth: 120 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingVertical: Space.xxs },
  moment: { flexDirection: 'row', alignItems: 'center', gap: Space.md, paddingVertical: Space.sm, paddingHorizontal: Space.xs, borderRadius: Radii.control },
  momentHover: { backgroundColor: Maple.blueSoft },
  exercise: { flexDirection: 'row', alignItems: 'center', gap: Space.md, padding: Space.md, borderRadius: Radii.card, backgroundColor: Maple.subtle },
  progressHead: { flexDirection: 'row', alignItems: 'center', gap: Space.lg },
  activity: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  tick: { width: Space.lg, height: Space.lg, borderRadius: Radii.pill, alignItems: 'center', justifyContent: 'center' },
  tickDone: { backgroundColor: Maple.success },
  tickTodo: { borderWidth: 1.5, borderColor: Maple.borderStrong },
  place: { gap: Space.xxs },
  steps: { flexDirection: 'row', gap: Space.sm },
  next: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  thumb: { width: THUMB_WIDTH, aspectRatio: 16 / 10, borderRadius: Radii.card, backgroundColor: Maple.navyDeep, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  thumbPlay: { width: Space.xxl, height: Space.xxl, borderRadius: Radii.pill, backgroundColor: Maple.surface, alignItems: 'center', justifyContent: 'center' },
  thumbLength: { position: 'absolute', right: Space.xs, bottom: Space.xs, backgroundColor: Maple.navy, borderRadius: Radii.control, paddingHorizontal: Space.xs },
  checkBox: { backgroundColor: Maple.subtle, borderRadius: Radii.card, padding: Space.lg, gap: Space.md },
});
