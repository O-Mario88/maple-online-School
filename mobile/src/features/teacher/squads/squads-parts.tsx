/** Small pieces the Study Squads tabs share: the tinted tile, a chat's dot, a standing pill, a list row and the filter button. */
import { type ReactNode, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { ControlHeight, Maple, MarkTile, Radii, Space, TypeScale } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { Done } from '@/features/learner/activity/parts';
import { CheckRow } from '@/features/teacher/marking/marking-parts';
import type { IconName } from '@/lib/icons';

import { type CaseKind, CHAT_LABEL, type ChatState, type SquadMark, TASK_LABEL, type TaskStatus } from './squads-page';

export type TileTone = keyof typeof MarkTile;

interface TileProps {
  readonly tone: TileTone;
  readonly icon?: IconName;
  /** Letters in place of an icon: x², 1/2. */
  readonly text?: string;
  /** A fraction: one number over another. */
  readonly over?: readonly [string, string];
  readonly size?: number;
}

export function Tile({ tone, icon, text, over, size = 44 }: TileProps) {
  const { bg, fg } = MarkTile[tone];
  return (
    <View aria-hidden style={[styles.tile, { width: size, height: size, backgroundColor: bg }]}>
      {icon ? <Icon name={icon} size={Math.round(size * 0.52)} color={fg} /> : null}
      {text ? <Text style={[styles.tileText, { color: fg }]}>{text}</Text> : null}
      {over ? (
        <View style={styles.over}>
          <Text style={[styles.overText, { color: fg }]}>{over[0]}</Text>
          <View style={[styles.overRule, { backgroundColor: fg }]} />
          <Text style={[styles.overText, { color: fg }]}>{over[1]}</Text>
        </View>
      ) : null}
    </View>
  );
}

const MARKS: Readonly<Record<SquadMark, TileProps>> = {
  calculator: { tone: 'green', icon: 'calculator' },
  algebra: { tone: 'purple', text: 'x²' },
  geometry: { tone: 'peach', icon: 'setSquare' },
  fraction: { tone: 'blue', over: ['1', '2'] },
  chart: { tone: 'purple', icon: 'chart' },
  survey: { tone: 'red', icon: 'chart' },
  layout: { tone: 'peach', icon: 'draftingCompass' },
  book: { tone: 'blue', icon: 'book' },
};

export const MarkOf = ({ mark, size }: { mark: SquadMark; size?: number }) => <Tile {...MARKS[mark]} size={size} />;

const CASES: Readonly<Record<CaseKind, TileProps>> = {
  report: { tone: 'gold', icon: 'person' },
  link: { tone: 'gold', icon: 'link' },
  file: { tone: 'red', icon: 'doc' },
};
export const CaseTile = ({ kind, size }: { kind: CaseKind; size?: number }) => <Tile {...CASES[kind]} size={size} />;

const DOT: Readonly<Record<ChatState, string>> = { open: Maple.success, paused: Maple.gold, closed: Maple.muted };

export function ChatDot({ chat }: { chat: ChatState }) {
  return (
    <View style={styles.dotRow}>
      <View style={[styles.dot, { backgroundColor: DOT[chat] }]} />
      <Text style={styles.dotText}>{CHAT_LABEL[chat]}</Text>
    </View>
  );
}

const STATUS: Readonly<Record<TaskStatus, { readonly bg: string; readonly fg: string }>> = {
  submitted: { bg: Maple.successSoft, fg: Maple.successText },
  marked: { bg: Maple.successSoft, fg: Maple.successText },
  in_progress: { bg: Maple.blueSelected, fg: Maple.blueText },
  draft: { bg: Maple.subtle, fg: Maple.secondary },
};
export const StatusPill = ({ status }: { status: TaskStatus }) => <Badge label={TASK_LABEL[status]} {...STATUS[status]} />;

export function Badge({ label, bg = Maple.goldTint, fg = MarkTile.gold.fg }: { label: string; bg?: string; fg?: string }) {
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.badgeText, { color: fg }]}>{label}</Text>
    </View>
  );
}

/** A step of the chat's set-up: a solid tick when done, a warning while it waits. */
export const StepMark = ({ done }: { done: boolean }) => (done ? <Done size={20} /> : <Icon name="alert" size={20} color={Maple.warningText} />);

/** The gold count of what waits, as on the Moderation tab and the dashboard's review card. */
export function Count({ n }: { n: number }) {
  return (
    <View style={styles.count}>
      <Text style={styles.countText}>{String(n)}</Text>
    </View>
  );
}

interface ListRowProps {
  /** The row's name where its words don't say it all. */
  readonly says?: string;
  readonly hint?: string;
  readonly on: boolean;
  readonly onPress: () => void;
  readonly tile: ReactNode;
  readonly children: ReactNode;
  readonly aside?: ReactNode;
}

/** A row of a list beside its open item: the open one is blue with a navy bar at its left. */
export function ListRow({ says, hint, on, onPress, tile, children, aside }: ListRowProps) {
  return (
    <Tap onPress={onPress} selected={on} label={says} hint={hint} style={[styles.row, on && styles.rowOn]} hoverStyle={styles.rowHover}>
      {on ? <View style={styles.rowBar} /> : null}
      {tile}
      <View style={[ui.grow, ui.stackTight]}>{children}</View>
      {aside}
    </Tap>
  );
}

interface FilterProps<K extends string> {
  readonly label: string;
  readonly value: K;
  readonly options: readonly { readonly key: K; readonly label: string }[];
  readonly onChange: (key: K) => void;
}

/** The square filter button; `FilterChoices` shows its choices under the row it stands in. */
export function FilterButton({ label, open, narrowed, onPress }: { label: string; open: boolean; narrowed: boolean; onPress: () => void }) {
  return (
    <Tap onPress={onPress} label={label} expanded={open} style={[styles.filter, narrowed && styles.filterOn]} hoverStyle={styles.rowHover}>
      <Icon name="funnel" size={20} color={Maple.navy} />
    </Tap>
  );
}

export function FilterChoices<K extends string>({ label, value, options, onChange }: FilterProps<K>) {
  return (
    <View style={styles.choices} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => (
        <CheckRow key={o.key} radio label={o.label} checked={o.key === value} onChange={() => onChange(o.key)} />
      ))}
    </View>
  );
}

/** Whether a filter's choices are showing. */
export function useFold(): readonly [open: boolean, turn: () => void] {
  const [open, setOpen] = useState(false);
  return [open, () => setOpen((o) => !o)];
}

/** A quiet line with a lock or a shield: who can see what is above it. */
export function Quietly({ icon, says }: { icon: IconName; says: string }) {
  return (
    <View style={ui.row}>
      <Icon name={icon} size={18} color={Maple.secondary} />
      <Text style={[ui.quiet, ui.grow]}>{says}</Text>
    </View>
  );
}

/** The same wide-and-narrow pair of columns on every tab; one column where there is no room. */
export function Columns({ side, left, right }: { side: 'left' | 'right'; left: ReactNode; right: ReactNode }) {
  return (
    <View style={styles.columns}>
      <View style={side === 'left' ? styles.narrow : styles.wide}>{left}</View>
      <View style={side === 'left' ? styles.wideBesideNarrow : styles.narrowRight}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { alignItems: 'center', justifyContent: 'center', borderRadius: Radii.controlLarge },
  tileText: { ...TypeScale.label, fontWeight: '700' },
  over: { alignItems: 'center' },
  overText: { ...TypeScale.meta, lineHeight: 15, fontWeight: '700' },
  overRule: { width: 14, height: 2 },
  dotRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  dot: { width: 10, height: 10, borderRadius: Radii.pill },
  dotText: { ...TypeScale.bodySecondary, color: Maple.navy },
  badge: { alignSelf: 'flex-start', paddingHorizontal: Space.sm, paddingVertical: 3, borderRadius: Radii.pill },
  badgeText: { ...TypeScale.meta, fontWeight: '600' },
  count: { minWidth: 24, height: 24, paddingHorizontal: Space.xxs, borderRadius: Radii.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.goldSoft },
  countText: { ...TypeScale.meta, fontWeight: '700', color: Maple.navy },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 72, paddingHorizontal: Space.sm, paddingVertical: Space.sm, borderRadius: Radii.control },
  rowOn: { backgroundColor: Maple.blueSelected },
  rowHover: { backgroundColor: Maple.blueSoft },
  rowBar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 3, borderTopLeftRadius: Radii.control, borderBottomLeftRadius: Radii.control, backgroundColor: Maple.navy },
  filter: { width: ControlHeight.touch, height: ControlHeight.touch, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.surface },
  filterOn: { borderColor: Maple.navy, backgroundColor: Maple.blueSelected },
  choices: { paddingHorizontal: Space.sm, paddingVertical: Space.xs, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md },
  wide: { flex: 13, minWidth: 0, gap: Space.md },
  narrowRight: { flex: 7, minWidth: 0, gap: Space.md },
  narrow: { flex: 9, minWidth: 0, gap: Space.md },
  wideBesideNarrow: { flex: 19, minWidth: 0, gap: Space.md },
});
