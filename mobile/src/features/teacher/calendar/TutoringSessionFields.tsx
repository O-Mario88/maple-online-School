/**
 * The tutoring part of the calendar's Schedule a Session sheet (Edwin, 18 Dec 2026: teachers create tutoring
 * sessions the way they schedule live classes, then add learners or let learners register). Shown when the
 * Tutoring category is chosen; the session is saved by POST /api/v1/tutoring/sessions/.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Chip, ChipRow, Field, Type } from '@/components/ui';
import { Switch } from '@/components/ui/switch';
import { Maple, Space } from '@/constants/maple';

export type TutoringMode = 'one' | 'group';

/** The fields as the teacher fills them in; the price is the text typed. */
export interface TutoringDraft {
  mode: TutoringMode;
  seats: number;
  price: string;
  open: boolean;
  learners: number[];
}

export interface TutoringSessionInput {
  mode: TutoringMode;
  seats: number;
  priceMinor: number;
  open: boolean;
  learners: number[];
}

export interface TutoringLearner {
  id: number;
  name: string;
  /** The class they are in with this teacher, or "Tutoring". */
  detail?: string;
}

/** Each learner's chip label: their name, with their class when another learner has the same name. */
function chipLabels(learners: readonly TutoringLearner[]): Map<number, string> {
  const named = new Map<string, number>();
  for (const l of learners) named.set(l.name, (named.get(l.name) ?? 0) + 1);
  return new Map(learners.map((l) => [l.id, (named.get(l.name) ?? 0) > 1 && l.detail ? `${l.name} · ${l.detail}` : l.name]));
}

export const NEW_TUTORING: TutoringDraft = { mode: 'one', seats: 1, price: '', open: true, learners: [] };

const SEAT_OPTIONS = [2, 4, 6, 8, 10] as const;
/** Past this many learners the teacher finds them by name. */
const SEARCH_FROM = 12;
const DEFAULT_GROUP_SEATS = 4;

/** The session to create, or what to fix first. */
export function tutoringInput(d: TutoringDraft): { ok: true; value: TutoringSessionInput } | { ok: false; error: string } {
  const priceMinor = Number(d.price.replace(/[^\d]/g, ''));
  if (!priceMinor) return { ok: false, error: 'Set the session’s price.' };
  const seats = d.mode === 'one' ? 1 : d.seats;
  if (d.learners.length > seats) {
    return { ok: false, error: d.mode === 'one' ? 'A 1:1 session has one learner.' : 'You added more learners than seats.' };
  }
  if (d.learners.length === 0 && !d.open) {
    return { ok: false, error: 'Add a learner, or let learners register from your page.' };
  }
  return { ok: true, value: { mode: d.mode, seats, priceMinor, open: d.open, learners: d.learners } };
}

export function TutoringSessionFields({
  value,
  onChange,
  learners,
}: {
  value: TutoringDraft;
  onChange: (next: TutoringDraft) => void;
  learners: readonly TutoringLearner[];
}) {
  const set = (patch: Partial<TutoringDraft>) => onChange({ ...value, ...patch });
  const labels = chipLabels(learners);
  const [find, setFind] = useState('');
  const needle = find.trim().toLowerCase();
  const shown = needle
    ? learners.filter((l) => value.learners.includes(l.id) || (labels.get(l.id) ?? l.name).toLowerCase().includes(needle))
    : learners;
  const pickMode = (mode: TutoringMode) => set({ mode, seats: mode === 'one' ? 1 : Math.max(value.seats, DEFAULT_GROUP_SEATS) });
  const toggleLearner = (id: number) =>
    set({ learners: value.learners.includes(id) ? value.learners.filter((x) => x !== id) : [...value.learners, id] });

  return (
    <View style={s.group}>
      <View style={s.group}>
        <Type role="meta">Session type</Type>
        <ChipRow>
          <Chip label="1:1" selected={value.mode === 'one'} onPress={() => pickMode('one')} />
          <Chip label="Group" selected={value.mode === 'group'} onPress={() => pickMode('group')} />
        </ChipRow>
      </View>

      {value.mode === 'group' ? (
        <View style={s.group}>
          <Type role="meta">Seats</Type>
          <ChipRow>
            {SEAT_OPTIONS.map((n) => (
              <Chip key={n} label={String(n)} selected={value.seats === n} onPress={() => set({ seats: n })} />
            ))}
          </ChipRow>
        </View>
      ) : null}

      <Field
        label="Price per learner (UGX)"
        value={value.price}
        onChangeText={(price) => set({ price })}
        placeholder="e.g. 15000"
        keyboardType="number-pad"
      />

      <View style={s.group}>
        <Type role="meta">Add learners</Type>
        {learners.length > SEARCH_FROM ? (
          <Field label="Find a learner" value={find} onChangeText={setFind} placeholder="Type a name or class" autoCapitalize="none" />
        ) : null}
        {learners.length > 0 ? (
          <ChipRow>
            {shown.map((l) => (
              <Chip key={l.id} label={labels.get(l.id) ?? l.name} selected={value.learners.includes(l.id)} onPress={() => toggleLearner(l.id)} />
            ))}
          </ChipRow>
        ) : (
          <Type role="meta">No learners yet. Keep it open so learners can register from your page.</Type>
        )}
        <Type role="meta">Each learner you add is sent the session and pays to confirm their place.</Type>
      </View>

      <View style={s.switchRow}>
        <View style={s.fill}>
          <Type role="label">Open for registration</Type>
          <Type role="meta">Learners can register and pay for the seats left from your page.</Type>
        </View>
        <Switch
          value={value.open}
          onValueChange={(open) => set({ open })}
          trackColor={{ false: Maple.borderStrong, true: Maple.blue }}
          accessibilityLabel="Open for registration"
        />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  group: { gap: Space.xs },
  fill: { flex: 1, gap: Space.xxs },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
});
