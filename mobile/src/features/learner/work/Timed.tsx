/** Work with a time limit: what the learner reads before they start it, the clock while they work, and its end. */
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { countOf } from '@/lib/plural';
import { toast } from '@/lib/toast';

import { card } from './work-style';
import { WorkButton } from './WorkButton';
import { clockText, CLOSED, type WorkPage } from './workspace';

const SECOND_MS = 1000;
/** The learner is told once when this much is left, and the clock turns red. */
const LAST_SECONDS = 5 * 60;
/** Maple takes what was sent on the bell for half a minute, then hands in what it has. */
const SETTLES_MS = 40 * SECOND_MS;

/** The seconds left by Maple's clock, counted down here; null where nothing is being timed. `onEnd` is called once. */
export function useSecondsLeft(timed: WorkPage['timed'], onEnd: () => void): number | null {
  const [left, setLeft] = useState(timed?.seconds_left ?? null);
  const rung = useRef(false);
  const end = useEffectEvent(onEnd);
  useEffect(() => {
    const given = timed?.seconds_left ?? null;
    if (given === null) return undefined;
    const endsAt = Date.now() + given * SECOND_MS;
    const ticking = setInterval(() => {
      const now = Math.max(0, Math.ceil((endsAt - Date.now()) / SECOND_MS));
      setLeft(now);
      if (now === LAST_SECONDS) toast('5 minutes left.');
      if (now > 0 || rung.current) return;
      rung.current = true;
      end();
    }, SECOND_MS);
    return () => clearInterval(ticking);
  }, [timed]);
  return timed ? left : null;
}

export function TimeLeft({ seconds }: { seconds: number }) {
  const last = seconds <= LAST_SECONDS;
  const color = last ? Maple.errorText : Maple.navy;
  return (
    <View style={[styles.left, last && styles.leftLast]} accessible accessibilityRole="timer" accessibilityLabel={`Time left: ${countOf(Math.ceil(seconds / 60), 'minute')}`}>
      <Icon name="clock" size={16} color={color} />
      <Text style={[styles.leftText, { color }]}>{`${clockText(seconds)} left`}</Text>
    </View>
  );
}

export function StartWork({ work, onStart }: { work: WorkPage; onStart: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    try {
      await onStart();
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : 'Could not start. Please try again.');
      setBusy(false);
    }
  };
  return (
    <View style={[card.card, styles.start]}>
      <View style={card.row}>
        <Icon name="clock" size={24} color={Maple.blue} />
        <Text style={[card.title, card.grow]} accessibilityRole="header">
          {`You have ${countOf(work.timed?.minutes ?? 0, 'minute')}`}
        </Text>
      </View>
      <Text style={styles.words}>The task opens when you press Start, and your time begins then.</Text>
      <Text style={styles.words}>The clock keeps running if you leave. When time runs out, what you have written is handed in as it is.</Text>
      {work.closed ? <Text style={styles.words}>{CLOSED}</Text> : <WorkButton label="Start" icon="playFill" busy={busy} onPress={() => void start()} />}
    </View>
  );
}

/** Stands where the work was once the time is up. Maple is asked again when it has dealt with what was written. */
export function TimeUp({ written, readAgain }: { written: boolean; readAgain: () => Promise<unknown> }) {
  const settle = useEffectEvent(() => void readAgain().catch(() => undefined));
  useEffect(() => {
    const waiting = setTimeout(settle, SETTLES_MS);
    return () => clearTimeout(waiting);
  }, []);
  return (
    <View style={card.card} accessibilityLiveRegion="polite">
      <Text style={card.title} accessibilityRole="header">
        Time is up
      </Text>
      <Text style={styles.words}>
        {written
          ? 'What you had written is being handed in as it is.'
          : 'Nothing was written before the time ran out, so nothing was handed in. Tell your teacher if something went wrong.'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  start: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: Space.sm, padding: Space.lg, marginTop: Space.sm },
  words: { ...TypeScale.body, color: Maple.body },
  left: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingHorizontal: Space.sm, paddingVertical: 2, borderRadius: Radii.control, backgroundColor: Maple.blueSelected },
  leftLast: { backgroundColor: Maple.errorSoft },
  leftText: { ...TypeScale.label, fontVariant: ['tabular-nums'] },
});
