/** Small pieces the marking workspace's cards and drawers share: a status pill, a mark pill, a select, a table, a bar and the pop-up. */
import { createContext, type ReactNode, useContext, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { Modal } from '@/components/ui/Modal';
import { ControlHeight, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import type { IconName } from '@/lib/icons';
import { useWindowDimensions } from '@/lib/window-size';

import { type Level, LEVELS, type Tone } from './marking-page';

const TONE: Readonly<Record<Tone, { readonly fg: string; readonly bg: string }>> = {
  good: { fg: Maple.successText, bg: Maple.successSoft },
  bad: { fg: Maple.errorText, bg: Maple.errorSoft },
  info: { fg: Maple.blueText, bg: Maple.blueSoft },
  warning: { fg: Maple.navy, bg: Maple.goldSoft },
  quiet: { fg: Maple.secondary, bg: Maple.subtle },
};

export const toneColor = (tone: Tone): string => TONE[tone].fg;

export function Pill({ label, tone }: { label: string; tone: Tone }) {
  return (
    <View style={[styles.pill, { backgroundColor: TONE[tone].bg }]}>
      <Text style={[styles.pillText, { color: TONE[tone].fg }]}>{label}</Text>
    </View>
  );
}

/** A criterion's marks: green where every mark was earned, gold where some were not, plain while it is unmarked. */
export function MarkPill({ marks, max }: { marks: number | null; max: number }) {
  const tone: Tone = marks === null ? 'quiet' : marks === max ? 'good' : 'warning';
  return (
    <View style={[styles.markPill, { backgroundColor: TONE[tone].bg }]}>
      <Text style={styles.markText}>{`${marks ?? '–'}/${max}`}</Text>
    </View>
  );
}

/** A panel with a hairline border inside a card, as the design sets tables and rows apart. */
export function Inner({ children, flush = false }: { children: ReactNode; flush?: boolean }) {
  return <View style={[styles.inner, flush && styles.innerFlush]}>{children}</View>;
}

interface SelectProps<K extends string> {
  readonly label: string;
  readonly value: K;
  readonly options: readonly { readonly key: K; readonly label: string }[];
  readonly onChange: (key: K) => void;
  /** Shown above the box; without it the label is read to screen readers only. */
  readonly showLabel?: boolean;
  /** The words and the chevron alone, with no box round them: a picker under a page's title. */
  readonly plain?: boolean;
  readonly icon?: IconName;
}

/** A box that opens its options in place. */
export function SelectBox<K extends string>({ label, value, options, onChange, showLabel = false, plain = false, icon }: SelectProps<K>) {
  const [open, setOpen] = useState(false);
  const chosen = options.find((o) => o.key === value);
  return (
    <View style={ui.stackTight}>
      {showLabel ? <Text style={ui.label}>{label}</Text> : null}
      <Tap onPress={() => setOpen((o) => !o)} label={`${label}: ${chosen?.label ?? 'none chosen'}`} expanded={open} style={plain ? styles.selectPlain : styles.select}>
        {icon ? <Icon name={icon} size={18} color={Maple.navy} /> : null}
        <Text style={[ui.text, plain ? styles.plainText : styles.selectText, !chosen && styles.placeholder]} numberOfLines={1}>
          {chosen?.label ?? 'Choose'}
        </Text>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={18} color={Maple.navy} />
      </Tap>
      {open ? (
        <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel={label}>
          {options.map((o) => (
            <Tap
              key={o.key}
              role="radio"
              checked={o.key === value}
              label={o.label}
              onPress={() => {
                onChange(o.key);
                setOpen(false);
              }}
              style={[styles.option, o.key === value && styles.optionOn]}
              hoverStyle={styles.optionHover}>
              <Text style={[ui.text, o.key === value && styles.optionTextOn]}>{o.label}</Text>
            </Tap>
          ))}
        </View>
      ) : null}
    </View>
  );
}

interface TableProps {
  readonly columns: readonly string[];
  readonly rows: readonly (readonly ReactNode[])[];
  /** Column widths as shares of the table; the first is 2 and the rest 1 where none is given. */
  readonly flex?: readonly number[];
  /** A last row set in bold: a total. */
  readonly total?: readonly ReactNode[];
  /** Says what the table holds, for screen readers. */
  readonly says: string;
  /** The first column's cells are set in bold, as the design's row labels are. */
  readonly boldFirst?: boolean;
  /** Its cells stand closer together on a phone, for a table of many columns. `closest` leaves room for a box to type in. */
  readonly tight?: boolean | 'closest';
}

/** A plain table: a tinted head and hairlines between rows. Text cells wrap; the table never runs wider than its card. */
export function DataTable({ columns, rows, flex, total, says, boldFirst = true, tight = false }: TableProps) {
  const { width } = useWindowDimensions();
  const close = tight && width <= DRAWER_WIDTH && (tight === 'closest' ? styles.cellClosest : styles.cellTight);
  const share = (i: number) => ({ flex: flex?.[i] ?? (i === 0 ? 2 : 1) });
  const cell = (c: ReactNode, i: number, bold: boolean) => (
    <View key={i} style={[styles.cell, share(i), close]}>
      {typeof c === 'string' || typeof c === 'number' ? <Text style={[ui.text, styles.cellText, bold && styles.cellBold, i > 0 && styles.cellEnd]}>{c}</Text> : c}
    </View>
  );
  return (
    <View style={styles.table} accessibilityLabel={says}>
      <View style={[styles.tr, styles.th]}>
        {columns.map((c, i) => (
          <View key={c} style={[styles.cell, share(i), close]}>
            <Text style={[ui.quiet, styles.thText, i > 0 && styles.cellEnd]}>{c}</Text>
          </View>
        ))}
      </View>
      {rows.map((r, at) => (
        <View key={at} style={[styles.tr, styles.trLine]}>
          {r.map((c, i) => cell(c, i, boldFirst && i === 0))}
        </View>
      ))}
      {total ? <View style={[styles.tr, styles.trLine, styles.totalRow]}>{total.map((c, i) => cell(c, i, true))}</View> : null}
    </View>
  );
}

interface LevelChoiceProps {
  /** What is assessed: the criterion's name. */
  readonly name: string;
  /** The curriculum outcome the criterion assesses; '' where it assesses none. */
  readonly outcome: string;
  readonly value: Level | null;
  readonly onChange: (level: Level) => void;
}

/** The level a teacher gives on one criterion: one of Maple's three formative levels. Nothing is chosen for them. */
export function LevelChoice({ name, outcome, value, onChange }: LevelChoiceProps) {
  return (
    <View style={styles.level}>
      <View style={ui.stackTight}>
        <Text style={ui.strong}>{name}</Text>
        {outcome ? <Text style={ui.quiet}>{outcome}</Text> : null}
      </View>
      <View style={styles.levels} accessibilityRole="radiogroup" accessibilityLabel={`Level for ${name}`}>
        {LEVELS.map((l) => (
          <Tap key={l.key} role="radio" checked={l.key === value} label={`${name}: ${l.label}`} onPress={() => onChange(l.key)} style={[styles.levelTap, l.key === value && styles.levelOn]} hoverStyle={styles.optionHover}>
            <Text style={[styles.levelText, l.key === value && styles.optionTextOn]}>{l.short}</Text>
          </Tap>
        ))}
      </View>
    </View>
  );
}

/** How much of something was seen: a navy bar on a pale track. */
export function Bar({ done, of }: { done: number; of: number }) {
  const share = of > 0 ? Math.min(1, done / of) : 0;
  return (
    <View style={styles.track}>
      <View style={[styles.fill, { width: `${share * 100}%` }]} />
    </View>
  );
}

/** A tick box with its label; `radio` draws it round, for one choice among several. */
export function CheckRow({ label, checked, onChange, detail, radio = false }: { label: string; checked: boolean; onChange: (on: boolean) => void; detail?: string; radio?: boolean }) {
  return (
    <Tap role={radio ? 'radio' : 'checkbox'} checked={checked} label={label} onPress={() => onChange(!checked)} style={styles.check}>
      <View style={[styles.box, radio && styles.boxRound, checked && styles.boxOn]}>{checked ? <Icon name="tick" size={14} color={Maple.white} strokeWidth={3} /> : null}</View>
      <View style={styles.checkWords}>
        <Text style={ui.text}>{label}</Text>
        {detail ? <Text style={ui.quiet}>{detail}</Text> : null}
      </View>
    </Tap>
  );
}

interface MarkBoxProps {
  readonly label: string;
  readonly value: string;
  readonly max: number;
  readonly onChange: (text: string) => void;
}

/** Whole marks typed for a criterion, from 0 to what it carries; null while the box is empty or wrong. */
export function marksTyped(text: string, max: number): number | null {
  const t = text.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n <= max ? n : null;
}

/** A small box for a criterion's marks, with what it carries beside it. */
export function MarkBox({ label, value, max, onChange }: MarkBoxProps) {
  const wrong = value.trim() !== '' && marksTyped(value, max) === null;
  return (
    <View style={styles.markBox}>
      <TextInput value={value} onChangeText={onChange} accessibilityLabel={label} keyboardType="number-pad" maxLength={3} style={[ui.input, styles.markInput, wrong && styles.markWrong]} />
      <Text style={[ui.text, styles.markOf]}>{`/ ${max}`}</Text>
    </View>
  );
}

interface DrawerProps {
  readonly visible: boolean;
  readonly title: string;
  readonly subtitle?: string;
  readonly onClose: () => void;
  /** Room for a table with a picker in each row; `table` where it has four columns. */
  readonly wide?: boolean | 'table';
  /** The drawer's actions, kept in view under its scrolling body. */
  readonly footer?: ReactNode;
  readonly children: ReactNode;
}

export const DRAWER_WIDTH = 480;
const WIDE_DRAWER = 560;
const TABLE_DRAWER = 740;

/** Why the page's last action was refused; a drawer shows it beside its buttons. */
export const ProblemContext = createContext<string | null>(null);

/** A refused action in the server's words, read out when it appears. */
export function Problem({ says }: { says: string | null }) {
  if (!says) return null;
  return (
    <Text style={ui.error} accessibilityLiveRegion="polite" accessibilityRole="alert">
      {says}
    </Text>
  );
}

/** A small box in the middle of the page, only as tall as what it holds, so the teacher never leaves what is open. */
export function Drawer({ visible, title, subtitle, onClose, footer, wide, children }: DrawerProps) {
  const { width } = useWindowDimensions();
  // On a phone the buttons follow the content, so they never crowd out what they act on.
  const phone = width <= DRAWER_WIDTH;
  const problem = useContext(ProblemContext);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.scrim} testID="drawer-page">
        <Tap onPress={onClose} label="Close this panel" style={StyleSheet.absoluteFill}>
          <View />
        </Tap>
        <View style={[styles.drawer, wide && styles.drawerWide, wide === 'table' && styles.drawerTable]} accessibilityViewIsModal testID="drawer-box">
          <View style={styles.drawerHead}>
            <View style={ui.grow}>
              <Text style={styles.drawerTitle} accessibilityRole="header">
                {title}
              </Text>
              {subtitle ? <Text style={ui.text}>{subtitle}</Text> : null}
            </View>
            <Tap onPress={onClose} label="Close" style={styles.close} hoverStyle={styles.optionHover}>
              <Icon name="close" size={20} color={Maple.navy} />
            </Tap>
          </View>
          <ScrollView automaticallyAdjustKeyboardInsets style={styles.drawerScroll} contentContainerStyle={styles.drawerBody} keyboardShouldPersistTaps="handled">
            {children}
            <Problem says={problem} />
            {footer && phone ? <View style={styles.drawerFootInline}>{footer}</View> : null}
          </ScrollView>
          {footer && !phone ? <View style={styles.drawerFoot}>{footer}</View> : null}
        </View>
      </View>
    </Modal>
  );
}

/** A titled part of a drawer. */
export function Part({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <View style={ui.stack}>
      <View style={ui.stackTight}>
        <Text style={ui.title} accessibilityRole="header">
          {title}
        </Text>
        {note ? <Text style={ui.quiet}>{note}</Text> : null}
      </View>
      {children}
    </View>
  );
}

/** A label and its value on one line, as the drawers' summaries set them. */
export function Facts({ items }: { items: readonly (readonly [label: string, value: string])[] }) {
  return (
    <Inner flush>
      {items.map(([label, value], i) => (
        <View key={label} style={[styles.fact, i > 0 && styles.trLine]}>
          <Text style={[ui.text, styles.factLabel]}>{label}</Text>
          <Text style={[ui.strong, styles.factValue]}>{value}</Text>
        </View>
      ))}
    </Inner>
  );
}

const styles = StyleSheet.create({
  pill: { alignSelf: 'flex-start', paddingHorizontal: Space.sm, paddingVertical: 2, borderRadius: Radii.control },
  pillText: { ...TypeScale.meta, fontWeight: '700' },
  markPill: { minWidth: 56, alignItems: 'center', paddingHorizontal: Space.sm, paddingVertical: 2, borderRadius: Radii.pill },
  markText: { ...TypeScale.label, fontWeight: '700', color: Maple.navy },
  inner: { borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.controlLarge, padding: Space.sm, gap: Space.sm, backgroundColor: Maple.surface },
  innerFlush: { padding: 0, gap: 0, overflow: 'hidden' },
  select: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: ControlHeight.touch, paddingHorizontal: Space.sm, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.surface },
  selectPlain: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: ControlHeight.touch, borderRadius: Radii.control },
  selectText: { flex: 1, color: Maple.navy },
  plainText: { ...TypeScale.body, color: Maple.navy },
  placeholder: { color: Maple.muted },
  options: { paddingVertical: Space.xxs, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.surface },
  option: { minHeight: ControlHeight.standard, justifyContent: 'center', paddingHorizontal: Space.sm },
  optionOn: { backgroundColor: Maple.blueSelected },
  optionHover: { backgroundColor: Maple.blueSoft },
  optionTextOn: { fontWeight: '700', color: Maple.navy },
  table: { borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control, overflow: 'hidden' },
  tr: { flexDirection: 'row', alignItems: 'center' },
  th: { backgroundColor: Maple.blueSelected },
  thText: { fontWeight: '700', color: Maple.navy },
  trLine: { borderTopWidth: 1, borderTopColor: Maple.border },
  totalRow: { backgroundColor: Maple.subtle },
  cell: { minWidth: 0, paddingHorizontal: Space.sm, paddingVertical: Space.xs, justifyContent: 'center' },
  cellTight: { paddingHorizontal: Space.xxs },
  cellClosest: { paddingLeft: Space.xxs, paddingRight: 2 },
  cellText: { color: Maple.navy },
  cellBold: { fontWeight: '700' },
  cellEnd: { textAlign: 'center' },
  level: { gap: Space.xs, paddingHorizontal: Space.sm, paddingVertical: Space.xs },
  levels: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  levelTap: { minHeight: ControlHeight.compact, justifyContent: 'center', paddingHorizontal: Space.sm, borderRadius: Radii.pill, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.surface },
  levelOn: { borderColor: Maple.blue, backgroundColor: Maple.blueSelected },
  levelText: { ...TypeScale.meta, fontWeight: '600', color: Maple.navy },
  track: { flex: 1, height: 8, borderRadius: Radii.pill, backgroundColor: Maple.blueSelected, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: Radii.pill, backgroundColor: Maple.navy },
  checkWords: { flexShrink: 1 },
  check: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm, minHeight: ControlHeight.compact, paddingVertical: Space.xxs },
  box: { width: 20, height: 20, marginTop: 1, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.borderStrong, alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.surface },
  boxRound: { borderRadius: Radii.pill },
  boxOn: { borderColor: Maple.blue, backgroundColor: Maple.blue },
  markBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.xxs },
  markInput: { width: 52, minWidth: 40, flexShrink: 1, minHeight: ControlHeight.standard, textAlign: 'center', paddingHorizontal: Space.xxs },
  markOf: { flexShrink: 0 },
  markWrong: { borderColor: Maple.error, backgroundColor: Maple.errorSoft },
  scrim: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Space.md, backgroundColor: Maple.overlay },
  drawer: { width: '100%', maxWidth: DRAWER_WIDTH, maxHeight: '80%', borderRadius: Radii.card, overflow: 'hidden', backgroundColor: Maple.surface },
  drawerScroll: { flexGrow: 0, flexShrink: 1 },
  drawerHead: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm, paddingHorizontal: Space.md, paddingVertical: Space.sm, borderBottomWidth: 1, borderBottomColor: Maple.border },
  drawerTitle: { ...TypeScale.sectionTitle, color: Maple.navy },
  close: { width: ControlHeight.touch, height: ControlHeight.touch, borderRadius: Radii.control, alignItems: 'center', justifyContent: 'center' },
  drawerBody: { padding: Space.md, gap: Space.md },
  drawerWide: { maxWidth: WIDE_DRAWER },
  drawerTable: { maxWidth: TABLE_DRAWER },
  drawerFootInline: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: Space.sm, paddingTop: Space.md, borderTopWidth: 1, borderTopColor: Maple.border },
  drawerFoot: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: Space.sm, paddingHorizontal: Space.md, paddingVertical: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
  fact: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm, paddingHorizontal: Space.sm, paddingVertical: Space.xs },
  factLabel: { flex: 2 },
  factValue: { flex: 3 },
});
