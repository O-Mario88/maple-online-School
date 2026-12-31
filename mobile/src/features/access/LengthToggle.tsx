/** The switch between paying for a month, a term or a year, wherever a learner's plan is chosen. */
import { StyleSheet, Text, View } from 'react-native';

import { Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import type { Length } from '@/lib/billing';

const full = (l: Length<string>) => (l.saving ? `${l.label} · ${l.saving}` : l.label);

/** compact shares one row equally, with the saving under each length, which are then its name to a screen reader: for phones and small boxes. */
export function LengthToggle<K extends string>({ lengths, value, onChange, compact = false }: { lengths: readonly Length<K>[]; value: K; onChange: (key: K) => void; compact?: boolean }) {
  return (
    <View style={[s.toggle, compact && s.toggleCompact]} accessibilityRole="tablist">
      {lengths.map((l) => {
        const on = l.key === value;
        return (
          <Tap key={l.key} role="tab" selected={on} label={compact ? undefined : full(l)} onPress={() => onChange(l.key)} style={[s.item, compact && s.itemCompact, on && s.on]}>
            <Text style={[s.text, on && s.textOn]} numberOfLines={1}>
              {compact ? l.short : full(l)}
            </Text>
            {compact && l.saving ? (
              <Text style={s.saving} numberOfLines={1}>
                {l.saving}
              </Text>
            ) : null}
          </Tap>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  toggle: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xxs, padding: Space.xxs, borderRadius: Radii.card, backgroundColor: Maple.surface, borderWidth: 1, borderColor: Maple.border, alignSelf: 'flex-start' },
  toggleCompact: { flexWrap: 'nowrap', alignSelf: 'stretch' },
  item: { paddingHorizontal: Space.md, paddingVertical: Space.xs, borderRadius: Radii.control },
  itemCompact: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Space.xxs },
  on: { backgroundColor: Maple.blueSoft },
  text: { ...TypeScale.label, color: Maple.body },
  textOn: { fontWeight: '700', color: Maple.blueText },
  saving: { ...TypeScale.meta, color: Maple.successText },
});
