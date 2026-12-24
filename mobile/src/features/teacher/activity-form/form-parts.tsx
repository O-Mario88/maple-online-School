/** Small pieces the activity form's tabs share: the switch, the row of choices, a folding step, tick grids and list rows. */
import { type ReactNode, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { ControlHeight, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { IconTap, PageButton, TextBox } from '@/features/learner/activity/parts';
import { CheckRow } from '@/features/teacher/marking/marking-parts';
import type { IconName } from '@/lib/icons';

import type { Choice } from './form-page';

export function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <Tap role="switch" checked={on} label={label} onPress={() => onChange(!on)} style={styles.toggleTap}>
      <View style={[styles.track, on && styles.trackOn]}>
        <View style={styles.thumb} />
      </View>
    </Tap>
  );
}

interface CardProps {
  readonly title: string;
  readonly icon?: IconName;
  readonly aside?: ReactNode;
  /** Under the title: what the card is for. */
  readonly note?: string;
  readonly children?: ReactNode;
}

/** A card whose title stands over a hairline, as the design's main card does. */
export function FormCard({ title, icon, aside, note, children }: CardProps) {
  return (
    <View style={[ui.card, styles.card]}>
      <View style={[ui.between, styles.cardHead]}>
        <View style={[ui.titleRow, ui.grow]}>
          {icon ? <Icon name={icon} size={26} color={Maple.navy} /> : null}
          <Text style={ui.title} accessibilityRole="header">
            {title}
          </Text>
        </View>
        {aside}
      </View>
      {note ? <Text style={ui.text}>{note}</Text> : null}
      {children}
    </View>
  );
}

interface SegmentsProps<K extends string> {
  readonly label: string;
  readonly value: K;
  readonly options: readonly { readonly key: K; readonly label: string }[];
  readonly onChange: (key: K) => void;
  /** Two or three to a row, where one row has no room. */
  readonly wrap?: boolean;
}

/** One choice among a few, side by side in one outlined row. */
export function Segments<K extends string>({ label, value, options, onChange, wrap = false }: SegmentsProps<K>) {
  return (
    <View style={[styles.segments, wrap && styles.segmentsWrap]} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o, i) => {
        const on = o.key === value;
        return (
          <Tap key={o.key} role="radio" checked={on} label={o.label} onPress={() => onChange(o.key)} style={[styles.segment, wrap ? styles.segmentWrap : i > 0 && styles.segmentLine, on && styles.segmentOn]} hoverStyle={on ? undefined : styles.hover}>
            <Text style={[styles.segmentText, on && styles.segmentTextOn]} numberOfLines={1}>
              {o.label}
            </Text>
          </Tap>
        );
      })}
    </View>
  );
}

interface FoldProps {
  readonly number: number;
  readonly title: string;
  readonly aside: string;
  readonly open: boolean;
  readonly onPress: () => void;
  readonly children: ReactNode;
}

/** A numbered step that opens in place. */
export function Fold({ number, title, aside, open, onPress, children }: FoldProps) {
  return (
    <View style={[styles.fold, open && styles.foldOpen]}>
      <Tap onPress={onPress} expanded={open} label={`${title}, ${aside}`} style={[styles.foldHead, open && styles.foldHeadOpen]} hoverStyle={open ? undefined : styles.hover}>
        <View style={ui.number}>
          <Text style={ui.numberText}>{String(number)}</Text>
        </View>
        <Text style={[ui.title, ui.grow]}>{title}</Text>
        <Text style={ui.strong}>{aside}</Text>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={22} color={Maple.navy} />
      </Tap>
      {open ? <View style={styles.foldBody}>{children}</View> : null}
    </View>
  );
}

interface TickGridProps {
  readonly label: string;
  readonly options: readonly (Choice & { readonly detail?: string })[];
  readonly chosen: readonly string[];
  readonly onToggle: (key: string) => void;
  /** One to a row, for long labels. */
  readonly single?: boolean;
}

export function TickGrid({ label, options, chosen, onToggle, single = false }: TickGridProps) {
  return (
    <View style={ui.stackTight}>
      <Text style={ui.label}>{label}</Text>
      <View style={styles.grid}>
        {options.map((o) => (
          <View key={o.key} style={single ? styles.gridRow : styles.gridCell}>
            <CheckRow label={o.label} detail={o.detail} checked={chosen.includes(o.key)} onChange={() => onToggle(o.key)} />
          </View>
        ))}
      </View>
    </View>
  );
}

/** Two boxes side by side where there is room, one under the other on a phone. */
export const Pair = ({ children }: { children: ReactNode }) => <View style={styles.pair}>{children}</View>;
export const Half = ({ children }: { children: ReactNode }) => <View style={styles.half}>{children}</View>;

/** "+ Add prompt": one more row for a list. */
export function AddLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Tap onPress={onPress} label={label} style={styles.add} hoverStyle={styles.hover}>
      <Icon name="plus" size={20} color={Maple.blueText} />
      <Text style={ui.link}>{label}</Text>
    </Tap>
  );
}

interface LineListProps {
  /** "Learner prompts": the list's name, and what one of them is called. */
  readonly label: string;
  readonly one: string;
  readonly items: readonly string[];
  readonly max?: number;
  readonly onAdd: (text: string) => void;
  readonly onEdit: (at: number, text: string) => void;
  /** Absent where the order says nothing to a learner. */
  readonly onMove?: (at: number, by: 1 | -1) => void;
}

const LINE_MAX = 300;

/** A list the teacher writes line by line: each can be reworded, moved or removed, and one more added. */
export function LineList({ label, one, items, max = 8, onAdd, onEdit, onMove }: LineListProps) {
  const [writing, setWriting] = useState<{ readonly at: number; readonly text: string } | null>(null);
  const [moving, setMoving] = useState<number | null>(null);
  const keep = () => {
    if (!writing) return;
    if (writing.at === items.length) {
      if (writing.text.trim()) onAdd(writing.text);
    } else onEdit(writing.at, writing.text);
    setWriting(null);
  };
  const box = writing ? (
    <View style={styles.writing}>
      <View style={ui.grow}>
        <TextBox label={writing.at === items.length ? `New ${one}` : `Edit ${one} ${writing.at + 1}`} hideLabel autoFocus maxLength={LINE_MAX} value={writing.text} onChangeText={(text) => setWriting({ ...writing, text })} onSubmitEditing={keep} />
      </View>
      <PageButton look="quiet" label="Done" says={`Keep this ${one}`} onPress={keep} />
    </View>
  ) : null;
  return (
    <View style={ui.stack}>
      <Text style={ui.label}>{label}</Text>
      {items.map((text, i) =>
        writing?.at === i ? (
          <View key={`${i}-edit`}>{box}</View>
        ) : (
          <View key={`${i}-${text}`} style={styles.line}>
            {onMove ? <IconTap icon="grip" label={`Move ${one} ${i + 1}`} onPress={() => setMoving((m) => (m === i ? null : i))} /> : null}
            <Text style={[ui.text, styles.lineText]}>{text}</Text>
            {onMove && moving === i ? (
              <>
                <IconTap icon="arrowUp" label={`Move ${one} ${i + 1} up`} onPress={() => (onMove(i, -1), setMoving(Math.max(0, i - 1)))} />
                <IconTap icon="arrowDown" label={`Move ${one} ${i + 1} down`} onPress={() => (onMove(i, 1), setMoving(Math.min(items.length - 1, i + 1)))} />
              </>
            ) : null}
            <IconTap icon="edit" label={`Edit ${one} ${i + 1}`} onPress={() => setWriting({ at: i, text })} />
            <IconTap icon="trash" label={`Remove ${one} ${i + 1}`} onPress={() => onEdit(i, '')} />
          </View>
        ),
      )}
      {writing?.at === items.length ? box : null}
      {writing || items.length >= max ? null : <AddLink label={`Add ${one}`} onPress={() => setWriting({ at: items.length, text: '' })} />}
    </View>
  );
}

/** A box only the teacher sees, under a lock that says so. */
export function TeacherOnly({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (text: string) => void; placeholder?: string }) {
  return (
    <View style={ui.stackTight}>
      <View style={ui.row}>
        <Icon name="lock" size={20} color={Maple.navy} />
        <Text style={ui.label}>
          {label}
          <Text style={styles.only}>{'  ·  Teacher only'}</Text>
        </Text>
      </View>
      <TextBox label={`${label}, teacher only`} hideLabel tall maxLength={1000} value={value} onChangeText={onChange} placeholder={placeholder} />
    </View>
  );
}

/** A small box in a table the teacher fills in. */
export function CellBox({ label, value, onChange, bold = false }: { label: string; value: string; onChange: (text: string) => void; bold?: boolean }) {
  return <TextInput value={value} onChangeText={onChange} accessibilityLabel={label} maxLength={80} style={[ui.input, styles.cell, bold && styles.cellBold]} />;
}

const styles = StyleSheet.create({
  toggleTap: { minWidth: ControlHeight.touch, minHeight: ControlHeight.touch, alignItems: 'center', justifyContent: 'center' },
  track: { width: 48, height: 26, padding: 3, borderRadius: Radii.pill, backgroundColor: Maple.borderStrong, alignItems: 'flex-start' },
  trackOn: { backgroundColor: Maple.blue, alignItems: 'flex-end' },
  thumb: { width: 20, height: 20, borderRadius: Radii.pill, backgroundColor: Maple.white },
  card: { gap: Space.md },
  cardHead: { minHeight: ControlHeight.touch, paddingBottom: Space.xs, borderBottomWidth: 1, borderBottomColor: Maple.border },
  segments: { flexDirection: 'row', borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.borderStrong, overflow: 'hidden', backgroundColor: Maple.surface },
  segmentsWrap: { flexWrap: 'wrap' },
  segment: { flexGrow: 1, minHeight: ControlHeight.touch, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Space.md },
  segmentWrap: { minWidth: '33%' },
  segmentLine: { borderLeftWidth: 1, borderLeftColor: Maple.borderStrong },
  segmentOn: { backgroundColor: Maple.blue },
  segmentText: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  segmentTextOn: { color: Maple.white },
  hover: { backgroundColor: Maple.blueSoft },
  fold: { borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.border, overflow: 'hidden', backgroundColor: Maple.surface },
  foldOpen: { borderColor: Maple.blueLine },
  foldHead: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: ControlHeight.large, paddingHorizontal: Space.md },
  foldHeadOpen: { backgroundColor: Maple.blueSelected },
  foldBody: { gap: Space.md, padding: Space.lg },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Space.lg },
  gridCell: { width: '31%', minWidth: 200 },
  gridRow: { flexBasis: '100%' },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.md },
  half: { flexGrow: 1, flexBasis: 220, minWidth: 0 },
  line: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, minHeight: ControlHeight.large, paddingHorizontal: Space.sm, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.borderStrong },
  lineText: { flex: 1, minWidth: 0, paddingVertical: Space.xs, color: Maple.navy },
  writing: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  add: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: ControlHeight.touch, paddingHorizontal: Space.xs, borderRadius: Radii.control },
  only: { fontStyle: 'italic', fontWeight: '400', color: Maple.secondary },
  cell: { flex: 1, minWidth: 0, minHeight: ControlHeight.standard, paddingHorizontal: Space.xs },
  cellBold: { fontWeight: '700' },
});
