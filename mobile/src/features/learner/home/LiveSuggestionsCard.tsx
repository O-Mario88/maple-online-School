/**
 * The learner home's "Live Lessons for You" (real builds only): Maple's open live classes in the coming week the learner
 * hasn't registered for, with one tap to register (add it to their calendar and reminders). Hidden when there are none.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Type } from '@/components/ui';
import { Maple, Space } from '@/constants/maple';
import { useOpenClasses, useSaveOpenClass } from '@/lib/classes-hub/queries';
import { schoolDay } from '@/lib/format/dates';
import { addDays } from '@/lib/live-hub';
import { toast } from '@/lib/toast';

import { IconDisc, Panel, PanelHead } from './DashboardKit';
import { suggestLiveLessons } from './live-suggestions';

/** Days of open classes the card reads. */
const DAYS_AHEAD = 7;

export function LiveSuggestionsCard() {
  const now = useMemo(() => new Date(), []);
  const today = schoolDay(now);
  const classes = useOpenClasses(today, addDays(today, DAYS_AHEAD));
  const register = useSaveOpenClass();
  const suggestions = useMemo(() => suggestLiveLessons(classes.data ?? [], now), [classes.data, now]);
  if (suggestions.length === 0) return null;

  const onRegister = (id: number, title: string) =>
    register.mutate(
      { id, saved: true },
      { onSuccess: () => toast(`Registered for ${title}. It's in your calendar.`), onError: (e) => toast(e.message) },
    );

  return (
    <Panel>
      <PanelHead title="Live Lessons for You" icon="live" link={{ label: 'See all', href: '/learn/live' }} />
      {suggestions.map((c) => (
        <View key={c.id} style={s.row}>
          <IconDisc icon="live" color={Maple.blue} soft={Maple.blueSoft} size={36} />
          <View style={s.fill}>
            <Type role="label" lines={2}>
              {c.title}
            </Type>
            <Type role="meta">{[c.when, c.host].filter(Boolean).join(' · ')}</Type>
          </View>
          <Button
            label="Register"
            variant="secondary"
            size="compact"
            accessibilityHint={`Registers you for ${c.title}`}
            busy={register.isPending && register.variables?.id === c.id}
            onPress={() => onRegister(c.id, c.title)}
          />
        </View>
      ))}
    </Panel>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingVertical: Space.xxs },
  fill: { flex: 1 },
});
