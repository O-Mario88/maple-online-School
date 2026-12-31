/**
 * The pieces every card of the learner's home shares: the white panel, its heading with an optional
 * link, the thin coloured bar, the status chip and each subject's icon and colours.
 */
import { type Href, router } from 'expo-router';
import type { ReactNode } from 'react';
import { type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap, Type } from '@/components/ui';
import { Categorical, IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Palette } from '@/constants/palette';
import { fluidStyle, useFluidScale } from '@/lib/design-system/fluid-type';
import type { IconName } from '@/lib/icons';
import type { WorkState } from '@/lib/learning/work';

export const go = (href: Href) => router.push(href);

/** Text on the type scale in a colour of its own: a link, a status, the streak's orange. */
export function Tinted({ role, color, lines, children }: { role: 'meta' | 'label' | 'kpi'; color: string; lines?: number; children: ReactNode }) {
  return (
    <Text style={[fluidStyle(TypeScale[role], useFluidScale()), { color }]} numberOfLines={lines}>
      {children}
    </Text>
  );
}

export function Panel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.panel, style]}>{children}</View>;
}

interface HeadProps {
  title: string;
  icon: IconName;
  iconColor?: string;
  link?: { label: string; href: Href };
}

/** A card's title with its icon, and the link to the full page on the right. */
export function PanelHead({ title, icon, iconColor = Maple.navy, link }: HeadProps) {
  return (
    <View style={s.head}>
      <Icon name={icon} size={IconSize.standard} color={iconColor} />
      <Type role="cardTitle" style={s.headTitle}>
        {title}
      </Type>
      {link ? (
        <Tap onPress={() => go(link.href)} role="link" label={link.label} style={s.link}>
          <Tinted role="meta" color={Maple.blue}>
            {link.label}
          </Tinted>
          <Icon name="arrowRight" size={IconSize.inline} color={Maple.blue} />
        </Tap>
      ) : null}
    </View>
  );
}

/** A thin progress bar, out of 100. */
export function Bar({ value, color = Maple.blue, label }: { value: number; color?: string; label: string }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <View style={s.track} accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: pct }}>
      <View style={[s.fill, { width: `${pct}%`, backgroundColor: color }]} />
    </View>
  );
}

const STATUS: Readonly<Record<WorkState, { label: string; bg: string; fg: string; icon?: IconName }>> = {
  todo: { label: 'To do', bg: Maple.warningSoft, fg: Maple.warningText },
  submitted: { label: 'Submitted', bg: Maple.blueSoft, fg: Maple.blue, icon: 'check' },
  graded: { label: 'Marked', bg: Maple.successSoft, fg: Maple.successText, icon: 'check' },
};

/** Where a piece of work stands: to do, handed in or marked. */
export function WorkChip({ state }: { state: WorkState }) {
  const look = STATUS[state];
  return (
    <View style={[s.chip, { backgroundColor: look.bg }]}>
      {look.icon ? <Icon name={look.icon} size={12} color={look.fg} /> : null}
      <Tinted role="meta" color={look.fg}>
        {look.label}
      </Tinted>
    </View>
  );
}

interface SubjectLook {
  icon: IconName;
  color: string;
  soft: string;
}

const SUBJECTS: readonly [RegExp, SubjectLook][] = [
  [/math/i, { icon: 'calculator', color: Maple.blue, soft: Maple.blueSoft }],
  [/physic/i, { icon: 'atom', color: Categorical.teal, soft: Palette.teal100b }],
  [/chem/i, { icon: 'flask', color: Maple.success, soft: Maple.successSoft }],
  [/bio|science/i, { icon: 'leaf', color: Palette.green600, soft: Maple.successSoft }],
  [/english|literature|language/i, { icon: 'book', color: Palette.orange500b, soft: Palette.orange100 }],
  [/geog|history|social/i, { icon: 'globe', color: Categorical.sky, soft: Palette.blue100 }],
];
const OTHER: SubjectLook = { icon: 'book', color: Maple.blue, soft: Maple.blueSoft };

/** A subject's icon and colours, by its name. */
export function subjectLook(subject: string): SubjectLook {
  return SUBJECTS.find(([pattern]) => pattern.test(subject))?.[1] ?? OTHER;
}

/** A round tile holding an icon, in the subject's or the card's soft colour. */
export function IconDisc({ icon, color, soft, size = 40 }: { icon: IconName; color: string; soft: string; size?: number }) {
  return (
    <View style={[s.disc, { width: size, height: size, backgroundColor: soft }]}>
      <Icon name={icon} size={Math.round(size / 2)} color={color} />
    </View>
  );
}

const s = StyleSheet.create({
  panel: {
    gap: Space.sm,
    padding: Space.lg,
    borderRadius: Radii.panel,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  headTitle: { flex: 1 },
  link: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  // A centred tile would shrink the bar to nothing, so it takes the tile's width itself.
  track: { alignSelf: 'stretch', height: 6, borderRadius: Radii.pill, backgroundColor: Maple.blueSelected, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: Radii.pill },
  chip: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, paddingHorizontal: Space.xs, paddingVertical: 2, borderRadius: Radii.control },
  disc: { alignItems: 'center', justifyContent: 'center', borderRadius: Radii.pill },
});
