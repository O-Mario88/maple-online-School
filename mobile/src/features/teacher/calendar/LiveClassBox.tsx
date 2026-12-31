/**
 * A live class opened from the calendar (Edwin approved these boxes on 30 December 2026): open it, move it to another
 * time, or cancel it. Its learners are told of either, and their parents when it is cancelled.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { PageButton, TextBox } from '@/features/learner/activity/parts';
import { DayBox } from '@/features/school/kit/DayBox';
import { Drawer, Problem, SelectBox } from '@/features/teacher/marking/marking-parts';
import { dayLabel, momentIso, momentOf } from '@/features/teacher/squads/squad-sessions';
import { designClock, schoolDay } from '@/lib/format/dates';
import { useWindowDimensions } from '@/lib/window-size';

import { classState, countLearners, learnersBusy, type LiveClass, rangeLabel, REASON_MAX, saysWhy, startTimes, stillToCome } from './live-class';

export interface LiveClassActions {
  readonly open: (session: number) => void;
  /** Rejects with the server's reason; `anyway` keeps a time some of the learners don't have free. */
  readonly move: (live: LiveClass, change: { startsAt: string; reason: string; anyway: boolean }) => Promise<void>;
  readonly cancel: (live: LiveClass, reason: string) => Promise<void>;
}

interface BoxProps {
  readonly live: LiveClass;
  readonly startsAt: string;
  readonly minutes: number;
  readonly onClose: () => void;
  readonly actions: LiveClassActions;
}

/** Two boxes stand side by side from this width. */
const PAIR = 480;

export function LiveClassBox(p: BoxProps) {
  const [doing, setDoing] = useState<'class' | 'move' | 'cancel'>('class');
  const [now] = useState(() => new Date());
  if (doing === 'move') return <MoveClass {...p} now={now} />;
  if (doing === 'cancel') return <CancelClass {...p} />;
  const { live, startsAt, minutes } = p;
  const at = momentOf(startsAt);
  const state = classState(startsAt, minutes, now);
  return (
    <Drawer visible title={live.title} onClose={p.onClose}>
      <View style={ui.between}>
        <View style={ui.grow}>
          <Text style={ui.strong}>{`${dayLabel(at.day)} · ${rangeLabel(at.time, minutes)}`}</Text>
          <Text style={ui.quiet}>{`${live.className} · ${countLearners(live.learners)}`}</Text>
        </View>
        <Text style={styles.tag}>{state}</Text>
      </View>
      <PageButton block label="Open the class" icon="video" onPress={() => p.actions.open(live.session)} />
      {state === 'Planned' ? (
        <>
          <PageButton block look="quiet" label="Move to another time" icon="calendar" onPress={() => setDoing('move')} />
          <PageButton block look="danger" label="Cancel this class" onPress={() => setDoing('cancel')} />
        </>
      ) : null}
    </Drawer>
  );
}

const Why = ({ value, onChange }: { value: string; onChange: (to: string) => void }) => <TextBox tall label="Why (learners see this)" value={value} onChangeText={onChange} maxLength={REASON_MAX} />;

function MoveClass({ live, startsAt, minutes, onClose, actions, now }: BoxProps & { now: Date }) {
  const { width } = useWindowDimensions();
  const [at, setAt] = useState(() => momentOf(startsAt));
  const [reason, setReason] = useState('');
  /** The learners who have something else then, in the server's words. */
  const [busy, setBusy] = useState('');
  const [error, setError] = useState<string | null>(null);
  const change = (to: Partial<typeof at>) => {
    setBusy('');
    setError(null);
    setAt((a) => ({ ...a, ...to }));
  };
  const to = momentIso(at);
  const gone = !stillToCome(to, now);
  const move = () =>
    actions
      .move(live, { startsAt: to, reason: reason.trim(), anyway: busy !== '' })
      .then(onClose)
      .catch((e: unknown) => {
        const why = saysWhy(e, 'Could not move this class. Try again.');
        if (learnersBusy(e)) setBusy(why);
        else setError(why);
      });
  const two = width > PAIR;
  return (
    <Drawer visible title="Move this class" onClose={onClose}>
      <View style={two ? styles.pair : ui.stack}>
        <View style={two && styles.half}>
          <DayBox label="New day" value={at.day} min={schoolDay(now)} onChange={(day) => change({ day })} />
        </View>
        <View style={two && styles.half}>
          <SelectBox showLabel label="New time" value={at.time} options={startTimes(at.time, minutes)} onChange={(time) => change({ time })} />
        </View>
      </View>
      <Why value={reason} onChange={setReason} />
      {busy ? (
        <Text style={styles.warning} accessibilityLiveRegion="polite" accessibilityRole="alert">
          {busy}
        </Text>
      ) : null}
      {gone ? <Text style={ui.quiet}>Choose a time that is still to come.</Text> : null}
      <Problem says={error} />
      <PageButton block label={`${busy ? 'Move it anyway' : 'Move class'} and tell ${countLearners(live.learners)}`} disabled={gone || Date.parse(to) === Date.parse(startsAt) || !reason.trim()} onPress={move} />
      <PageButton block look="quiet" label="Keep the first time" onPress={onClose} />
    </Drawer>
  );
}

function CancelClass({ live, startsAt, onClose, actions }: BoxProps) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const at = momentOf(startsAt);
  const cancel = () => {
    setError(null);
    return actions
      .cancel(live, reason.trim())
      .then(onClose)
      .catch((e: unknown) => setError(saysWhy(e, 'Could not cancel this class. Try again.')));
  };
  return (
    <Drawer visible title="Cancel this class" onClose={onClose}>
      <Text style={ui.quiet}>{`${live.title}, ${dayLabel(at.day)} at ${designClock(startsAt)}.`}</Text>
      <Why value={reason} onChange={setReason} />
      <View style={styles.note}>
        <Text style={styles.noteText}>Learners and their parents are told at once. Nobody is marked absent, and nothing is owed as catch-up.</Text>
      </View>
      <Problem says={error} />
      <PageButton block look="danger" label={`Cancel class and tell ${countLearners(live.learners)}`} disabled={!reason.trim()} onPress={cancel} />
      <PageButton block look="quiet" label="Keep the class" onPress={onClose} />
    </Drawer>
  );
}

const styles = StyleSheet.create({
  tag: { ...TypeScale.meta, fontWeight: '600', color: Maple.navy, paddingHorizontal: Space.xs, paddingVertical: Space.xxs, borderRadius: Radii.pill, backgroundColor: Maple.subtle, overflow: 'hidden' },
  pair: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm },
  half: { flex: 1, minWidth: 0 },
  note: { padding: Space.sm, borderRadius: Radii.controlLarge, backgroundColor: Maple.blueSelected },
  noteText: { ...TypeScale.bodySecondary, color: Maple.body },
  warning: { ...TypeScale.bodySecondary, color: Maple.warningText, padding: Space.sm, borderRadius: Radii.controlLarge, backgroundColor: Maple.warningSoft },
});
