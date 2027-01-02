/** The Academic Structure page's small drawn parts: the tiles, the tab row, the level chips, pills and a plain table. */
import type { ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { useOpenTabInView } from '@/components/ui/open-tab-in-view';
import { Categorical, ControlHeight, Maple, Radii, Space, TabIndicator, TypeScale } from '@/constants/maple';
import { Card } from '@/features/portal/PortalParts';
import { type Tone, TONES } from '@/features/portal/tokens';

import { type CellStatus, type LevelChoice, type Standing, type Structure, type TabKey, TABS, type Tile, type TileKey } from './structure';

const TILE_TONES: Readonly<Record<TileKey, Tone>> = { campuses: 'blue', years: 'green', terms: 'purple', streams: 'green', subjects: 'blue', scales: 'blue', frameworks: 'orange' };
/** A scale's bands from the top one down: green, teal, blue, amber, then red. The green is the darker one, which white words can be read on. */
const BAND_COLOURS = [Maple.successText, Categorical.teal, Maple.blue, Maple.warning, Maple.error, Categorical.slate, Categorical.navy] as const;
const TABLE_MIN = 640;
/** What a tile gives up of its share of the row for the gaps between tiles: more on a phone, where a gap is a bigger part of the row. */
const TILE_GAP_SHARE = 2;
const TILE_GAP_SHARE_NARROW = 5;

/** The seven counts over the page; each opens its tab, and the open tab's tiles are marked. */
export function Tiles({ tiles, tab, onOpen, columns }: { tiles: readonly Tile[]; tab: TabKey; onOpen: (t: Tile) => void; columns: number }) {
  const picked = tiles.find((t) => t.tab === tab && (tab !== 'calendar' || t.key === 'campuses'));
  // A tile has no name of its own: a screen reader reads the three lines it shows, so its name cannot leave any out.
  return (
    <View style={s.tiles}>
      {tiles.map((t) => {
        const on = t.key === picked?.key;
        return (
          <Tap key={t.key} selected={on} onPress={() => onOpen(t)} style={[s.tile, { flexBasis: `${Math.floor(100 / columns) - (columns <= 2 ? TILE_GAP_SHARE_NARROW : TILE_GAP_SHARE)}%` }, on && s.tileOn]} hoverStyle={s.tileHover}>
            <Icon name={t.icon} size={28} color={TONES[TILE_TONES[t.key]].solid} />
            <Text style={[s.tileLabel, on && s.blueText]} numberOfLines={2}>
              {t.label}
            </Text>
            <Text style={s.tileCount}>{t.count}</Text>
            <Text style={s.small} numberOfLines={1}>
              {t.caption}
            </Text>
          </Tap>
        );
      })}
    </View>
  );
}

/** The card's tabs: blue text over a blue line for the one shown. */
export function TabRow({ tab, onTab }: { tab: TabKey; onTab: (t: TabKey) => void }) {
  const [strip, placed] = useOpenTabInView(tab);
  return (
    <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} style={s.tabs} contentContainerStyle={s.tabsInner} accessibilityRole="tablist">
      {TABS.map((t) => {
        const on = t.key === tab;
        return (
          <Tap key={t.key} role="tab" selected={on} onPress={() => onTab(t.key)} onLayout={placed(t.key)} style={[s.tab, on && s.tabOn]} hoverStyle={s.tabHover}>
            <Text style={[s.tabText, on && s.tabTextOn]}>{t.label}</Text>
          </Tap>
        );
      })}
    </ScrollView>
  );
}

/** "All Levels", then each level the school teaches with its classes ("O-Level (S1–S4)"). */
export function LevelChips({ levels, value, onChange }: { levels: Structure['levels']; value: LevelChoice; onChange: (v: LevelChoice) => void }) {
  const items: { id: LevelChoice; label: string }[] = [{ id: 'all', label: 'All Levels' }, ...levels.map((l) => ({ id: l.id as LevelChoice, label: l.range ? `${l.label} (${l.range})` : l.label }))];
  return (
    <View style={s.chips} accessibilityRole="radiogroup" accessibilityLabel="Level">
      {items.map((i) => {
        const on = i.id === value;
        return (
          <Tap key={String(i.id)} role="radio" checked={on} onPress={() => onChange(i.id)} style={[s.chip, on && s.chipOn]} hoverStyle={on ? undefined : s.chipHover}>
            <Text style={[s.chipText, on && s.chipTextOn]}>{i.label}</Text>
          </Tap>
        );
      })}
    </View>
  );
}

const CELL_WORDS: Readonly<Record<CellStatus, string>> = { core: 'Core', elective: 'Elective', mixed: 'Core & Elective', arranged: 'Arranged', none: '—', absent: '—' };

/** How a class takes a subject: Core with its tick, Elective, or a dash where it isn't taken. */
export function CellPill({ status }: { status: CellStatus }) {
  if (status === 'none' || status === 'absent')
    return (
      <Text style={s.dash} accessibilityLabel="Not offered">
        —
      </Text>
    );
  const core = status === 'core';
  return (
    <View style={[s.pill, core ? s.pillGreen : status === 'arranged' ? s.pillGrey : s.pillBlue]}>
      {core ? (
        <View style={s.tick}>
          <Icon name="check" size={10} color={Maple.white} />
        </View>
      ) : null}
      <Text style={[s.pillText, core ? s.greenText : status === 'arranged' ? s.greyText : s.blueText]}>{CELL_WORDS[status]}</Text>
    </View>
  );
}

/** Where a subject's material stands against its syllabus. */
export function StandingPill({ standing, label }: { standing: Standing; label: string }) {
  return (
    <View style={[s.pill, standing === 'verified' ? s.pillGreen : standing === 'adapted' ? s.pillBlue : s.pillAmber]}>
      <Text style={[s.pillText, standing === 'verified' ? s.greenText : standing === 'adapted' ? s.blueText : s.amberText]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** A plain coloured pill: a status such as Current, Active or Closed. */
export function StatePill({ label, tone }: { label: string; tone: 'green' | 'blue' | 'grey' | 'amber' }) {
  const box = { green: s.pillGreen, blue: s.pillBlue, grey: s.pillGrey, amber: s.pillAmber }[tone];
  const text = { green: s.greenText, blue: s.blueText, grey: s.greyText, amber: s.amberText }[tone];
  return (
    <View style={[s.pill, box]}>
      <Text style={[s.pillText, text]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** A grade's badge, coloured by how high its band sits. */
export function BandBadge({ label, index }: { label: string; index: number }) {
  return (
    <View style={[s.band, { backgroundColor: BAND_COLOURS[Math.min(index, BAND_COLOURS.length - 1)] }]}>
      <Text style={s.bandText}>{label}</Text>
    </View>
  );
}

export interface GridColumn {
  title: string;
  flex?: number;
  width?: number;
}
export interface GridRow {
  key: string;
  cells: ReactNode[];
  /** What opens when the row is pressed, and what a screen reader says pressing it does. The row's name is its own words. */
  onPress?: () => void;
  hint?: string;
}

/**
 * A plain table: a grey heading row and a line under each row. A narrow window scrolls it sideways.
 *
 * `fit` keeps the table to its card whenever `minWidth` allows: its flexible columns then share what the fixed ones
 * leave and wrap their text, where otherwise their longest text widens the table past the card and its last column
 * is cut off. The phone apps always share the width that way: there each row would otherwise take its columns' widths
 * from its own words, and no column would line up with its heading.
 */
export function Grid({ columns, rows, empty, minWidth = TABLE_MIN, fit = false }: { columns: readonly GridColumn[]; rows: readonly GridRow[]; empty: string; minWidth?: number; fit?: boolean }) {
  const size = (c: GridColumn) => (c.width ? { width: c.width } : fit || Platform.OS !== 'web' ? { flexGrow: c.flex ?? 1, flexShrink: 1, flexBasis: 0, width: 0, minWidth: 0 } : { flex: c.flex ?? 1, minWidth: 0 });
  const cells = (r: GridRow) =>
    r.cells.map((cell, i) => (
      <View key={columns[i].title} style={[s.cell, size(columns[i])]}>
        {typeof cell === 'string' || typeof cell === 'number' ? (
          <Text style={i === 0 ? s.first : s.body} numberOfLines={2}>
            {cell}
          </Text>
        ) : (
          cell
        )}
      </View>
    ));
  // A table with nothing to press in it still has to be reachable from the keyboard, to scroll it sideways.
  const reachable = rows.some((r) => r.onPress) ? undefined : 0;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.gridScroll} tabIndex={reachable} testID="grid-scroll">
      <View style={[s.grid, { minWidth }]}>
        <View style={s.gridHead}>
          {columns.map((c) => (
            <View key={c.title} style={[s.cell, size(c)]}>
              <Text style={s.headText} numberOfLines={1}>
                {c.title}
              </Text>
            </View>
          ))}
        </View>
        {rows.length === 0 ? <Text style={s.empty}>{empty}</Text> : null}
        {rows.map((r) =>
          r.onPress ? (
            <Tap key={r.key} hint={r.hint} onPress={r.onPress} style={s.gridRow} hoverStyle={s.rowHover}>
              {cells(r)}
            </Tap>
          ) : (
            <View key={r.key} style={s.gridRow}>
              {cells(r)}
            </View>
          ),
        )}
      </View>
    </ScrollView>
  );
}

/** A white card with its heading and, beside it, a control. */
export function Panel({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <Card style={s.panel}>
      <View style={s.panelHead}>
        <Text style={s.panelTitle} accessibilityRole="header">
          {title}
        </Text>
        {right}
      </View>
      {children}
    </Card>
  );
}

const s = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch', gap: Space.md },
  tile: { flexGrow: 1, minWidth: 0, padding: Space.sm, gap: Space.xxs, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  tileOn: { borderColor: Maple.blue, borderWidth: 1.5, backgroundColor: Maple.blueSoft },
  tileHover: { backgroundColor: Maple.subtle },
  tileLabel: { ...TypeScale.label, fontSize: 13, color: Maple.body, marginTop: Space.xs },
  tileCount: { ...TypeScale.kpi, color: Maple.navy },
  small: { ...TypeScale.meta, color: Maple.secondary },
  tabs: { flexGrow: 0, borderBottomWidth: 1, borderBottomColor: Maple.border },
  tabsInner: { gap: Space.xs },
  tab: { minHeight: ControlHeight.large, justifyContent: 'center', paddingHorizontal: Space.md, borderBottomWidth: TabIndicator.thickness, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: Maple.blue },
  tabHover: { backgroundColor: Maple.subtle },
  tabText: { ...TypeScale.nav, color: Maple.secondary },
  tabTextOn: { color: Maple.blue, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs, flexShrink: 1 },
  chip: { minHeight: ControlHeight.standard, justifyContent: 'center', paddingHorizontal: Space.sm, borderRadius: Radii.pill, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.surface },
  chipOn: { borderColor: Maple.blue, backgroundColor: Maple.blue },
  chipHover: { backgroundColor: Maple.blueSoft },
  chipText: { ...TypeScale.nav, color: Maple.navy },
  chipTextOn: { color: Maple.white, fontWeight: '600' },
  pill: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: Space.xxs, paddingHorizontal: Space.xs, minHeight: 24, borderRadius: Radii.pill },
  pillGreen: { backgroundColor: Maple.successSoft },
  pillBlue: { backgroundColor: Maple.blueSelected },
  pillGrey: { backgroundColor: Maple.disabledSurface },
  pillAmber: { backgroundColor: Maple.warningSoft },
  pillText: { ...TypeScale.meta, fontWeight: '600' },
  greenText: { color: Maple.successText },
  blueText: { color: Maple.blueText },
  greyText: { color: Maple.secondary },
  amberText: { color: Maple.warningText },
  tick: { width: 14, height: 14, borderRadius: 7, alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.success },
  dash: { ...TypeScale.bodySecondary, color: Maple.muted },
  band: { minWidth: 34, height: 24, paddingHorizontal: Space.xs, borderRadius: Radii.pill, alignItems: 'center', justifyContent: 'center' },
  bandText: { ...TypeScale.meta, fontWeight: '700', color: Maple.white },
  gridScroll: { flexGrow: 1 },
  grid: { flexGrow: 1 },
  gridHead: { flexDirection: 'row', alignItems: 'center', minHeight: 44, backgroundColor: Maple.subtle, borderBottomWidth: 1, borderBottomColor: Maple.border },
  gridRow: { flexDirection: 'row', alignItems: 'center', minHeight: 46, borderBottomWidth: 1, borderBottomColor: Maple.border },
  rowHover: { backgroundColor: Maple.subtle },
  cell: { paddingHorizontal: Space.xs, paddingVertical: Space.xxs, justifyContent: 'center' },
  headText: { ...TypeScale.button, color: Maple.navy },
  first: { ...TypeScale.bodySecondary, color: Maple.navy, fontWeight: '500' },
  body: { ...TypeScale.bodySecondary, color: Maple.body },
  empty: { ...TypeScale.bodySecondary, color: Maple.secondary, padding: Space.md },
  panel: { padding: Space.lg, gap: Space.md },
  panelHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.sm, flexWrap: 'wrap' },
  panelTitle: { ...TypeScale.sectionTitle, fontSize: 18, lineHeight: 26, color: Maple.navy, flexShrink: 1 },
});
