/**
 * Past Papers (/learn/past-papers) as the designs lay it out. On a desktop: the Library crumbs, the Exam
 * Resources banner, the mode switcher, exam chips, search with Subject / Year / Paper / Board menus and
 * Reset, the papers table and a Study Tip beside it. On a phone: the banner, chips, search with a filter
 * button and the paper cards. Saved papers, downloads, recent practice and progress have no record in
 * Maple, so they are left out.
 */
import { router } from 'expo-router';
import { type ReactNode, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Chip, ChipRow, EmptyState, IconButton, ModeButton, SearchField, Tap, useShell } from '@/components/ui';
import { Sheet, SheetButton } from '@/components/ui/Sheet';
import { IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import type { IconName } from '@/lib/icons';

import { PaperCards, PaperTable } from './PastPaperList';
import { ALL_FILTERS, examChips, examLabel, filterOptions, filterRows, type PaperFilters, type PastPaperRow } from './past-papers';
import { PastPapersHero } from './PastPapersHero';

type FilterKey = 'subject' | 'year' | 'paper' | 'board';
const MENUS: readonly { key: FilterKey; label: string; icon?: IconName }[] = [
  { key: 'subject', label: 'Subject' },
  { key: 'year', label: 'Year', icon: 'calendar' },
  { key: 'paper', label: 'Paper', icon: 'layers' },
  { key: 'board', label: 'Board', icon: 'cap' },
];
const SEARCH = 'Search by subject, year or paper';
const TIP = 'Practice past papers under timed conditions to build exam confidence and improve your speed.';
const RAIL_WIDTH = 300;

const openPaper = (r: PastPaperRow) => router.push({ pathname: '/learn/paper', params: { id: r.id } });

interface ViewProps {
  rows: readonly PastPaperRow[];
  /** Loading, an error or "no papers yet": shown under the banner in place of the list. */
  status?: ReactNode;
}

export function PastPapersView({ rows, status }: ViewProps) {
  const { wide } = useShell();
  const [tip, setTip] = useState(true);
  return (
    <View style={styles.page}>
      {wide ? <Crumbs /> : null}
      <View style={styles.columns}>
        <View style={styles.main}>
          <PastPapersHero wide={wide} />
          <View style={styles.mode}>
            <ModeButton />
          </View>
          {status ?? <Papers rows={rows} wide={wide} />}
        </View>
        {wide && tip ? (
          <View style={styles.rail}>
            <StudyTip onClose={() => setTip(false)} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

function Crumbs() {
  return (
    <View style={styles.crumbs}>
      <Icon name="library" size={IconSize.inline} color={Maple.secondary} />
      <Tap onPress={() => router.push('/learn/library')} role="link" label="Library" hoverStyle={styles.crumbHover}>
        <Text style={styles.crumbLink}>Library</Text>
      </Tap>
      <Icon name="chevronRight" size={IconSize.inline} color={Maple.secondary} />
      <Text style={styles.crumbHere}>Past Papers</Text>
    </View>
  );
}

const valueOf = (f: PaperFilters, key: FilterKey) => (f[key] === null ? null : String(f[key]));

function Papers({ rows, wide }: { rows: readonly PastPaperRow[]; wide: boolean }) {
  const [f, setF] = useState<PaperFilters>(ALL_FILTERS);
  const [menu, setMenu] = useState<FilterKey | 'all' | null>(null);
  const options = useMemo(() => filterOptions(rows), [rows]);
  const shown = useMemo(() => filterRows(rows, f), [rows, f]);
  const choices: Record<FilterKey, string[]> = { subject: options.subjects, year: options.years.map(String), paper: options.papers, board: options.boards };
  const choose = (key: FilterKey, value: string | null) => setF((was) => ({ ...was, [key]: key === 'year' && value !== null ? Number(value) : value }));
  const reset = () => setF((was) => ({ ...ALL_FILTERS, exam: was.exam }));
  const narrowed = MENUS.some((m) => f[m.key] !== null);
  const open = MENUS.find((m) => m.key === menu);

  return (
    <View style={styles.papers}>
      <ChipRow>
        {examChips(rows).map((e) => (
          <Chip key={e} label={examLabel(e)} selected={e === f.exam} onPress={() => setF((was) => ({ ...was, exam: e }))} />
        ))}
      </ChipRow>
      <View style={styles.toolbar}>
        <View style={wide ? styles.searchWide : styles.grow}>
          <SearchField label={SEARCH} placeholder={`${SEARCH}...`} value={f.query} onChangeText={(query) => setF((was) => ({ ...was, query }))} />
        </View>
        {wide ? (
          <>
            {MENUS.map((m) => (
              <Tap key={m.key} onPress={() => setMenu(m.key)} label={`${m.label}: ${valueOf(f, m.key) ?? 'All'}`} style={styles.menu} hoverStyle={styles.menuHover}>
                {m.icon ? <Icon name={m.icon} size={IconSize.inline} color={Maple.body} /> : null}
                <Text style={styles.menuText}>{`${m.label}: ${valueOf(f, m.key) ?? 'All'}`}</Text>
                <Icon name="chevronDown" size={IconSize.inline} color={Maple.body} />
              </Tap>
            ))}
            <Tap onPress={reset} label="Reset" style={styles.reset} hoverStyle={styles.menuHover}>
              <Icon name="restart" size={IconSize.inline} color={Maple.blueText} />
              <Text style={styles.resetText}>Reset</Text>
            </Tap>
          </>
        ) : (
          <IconButton icon="filter" label="Filters" variant="outline" dot={narrowed} onPress={() => setMenu('all')} />
        )}
      </View>
      {shown.length === 0 ? (
        <EmptyState icon="search" title="No papers match" body="Try another subject, year or paper." action={wide ? undefined : <SheetButton label="Reset" onPress={reset} />} />
      ) : wide ? (
        <PaperTable rows={shown} onStart={openPaper} />
      ) : (
        <PaperCards rows={shown} onStart={openPaper} />
      )}
      <Sheet visible={open !== undefined} title={open?.label ?? ''} onClose={() => setMenu(null)}>
        {open ? (
          <Options
            values={choices[open.key]}
            chosen={valueOf(f, open.key)}
            onChoose={(v) => {
              choose(open.key, v);
              setMenu(null);
            }}
          />
        ) : null}
      </Sheet>
      <Sheet visible={menu === 'all'} title="Filters" onClose={() => setMenu(null)}>
        {MENUS.map((m) => (
          <View key={m.key} style={styles.group}>
            <Text style={styles.groupTitle}>{m.label}</Text>
            <Options values={choices[m.key]} chosen={valueOf(f, m.key)} onChoose={(v) => choose(m.key, v)} />
          </View>
        ))}
        <SheetButton label="Reset" onPress={reset} />
        <SheetButton label="Done" primary onPress={() => setMenu(null)} />
      </Sheet>
    </View>
  );
}

/** All, then each value, the chosen one marked. */
function Options({ values, chosen, onChoose }: { values: readonly string[]; chosen: string | null; onChoose: (value: string | null) => void }) {
  return (
    <View style={styles.options}>
      {[null, ...values].map((v) => {
        const on = v === chosen;
        return (
          <Tap key={v ?? 'All'} onPress={() => onChoose(v)} label={v ?? 'All'} selected={on} style={[styles.option, on && styles.optionOn]} hoverStyle={styles.menuHover}>
            <Text style={[styles.optionText, on && styles.optionTextOn]}>{v ?? 'All'}</Text>
          </Tap>
        );
      })}
    </View>
  );
}

function StudyTip({ onClose }: { onClose: () => void }) {
  return (
    <View style={styles.tip}>
      <View style={styles.tipHead}>
        <Icon name="bulb" size={IconSize.standard} color={Maple.gold} />
        <Text style={styles.tipTitle}>Study Tip</Text>
        <IconButton icon="close" label="Close the study tip" onPress={onClose} />
      </View>
      <Text style={styles.tipText}>{TIP}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: Space.md },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.xl },
  main: { flex: 1, minWidth: 0, gap: Space.md },
  rail: { width: RAIL_WIDTH },
  mode: { flexDirection: 'row' },
  crumbs: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  crumbLink: { ...TypeScale.label, color: Maple.body },
  crumbHover: { opacity: 0.7 },
  crumbHere: { ...TypeScale.label, color: Maple.navy, fontWeight: '600' },
  papers: { gap: Space.md },
  toolbar: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.sm },
  searchWide: { flexGrow: 1, flexBasis: 280, maxWidth: 420 },
  grow: { flex: 1 },
  menu: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, height: 44, paddingHorizontal: Space.md, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  menuHover: { backgroundColor: Maple.subtle },
  menuText: { ...TypeScale.label, color: Maple.navy },
  reset: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, height: 44, paddingHorizontal: Space.sm, borderRadius: Radii.control },
  resetText: { ...TypeScale.label, color: Maple.blueText },
  group: { gap: Space.xs },
  groupTitle: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  option: { paddingHorizontal: Space.md, paddingVertical: Space.xs, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border },
  optionOn: { borderColor: Maple.blue, backgroundColor: Maple.blueSelected },
  optionText: { ...TypeScale.label, color: Maple.body },
  optionTextOn: { color: Maple.blueText },
  tip: { gap: Space.xs, padding: Space.md, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.goldSoft, backgroundColor: Maple.goldTint },
  tipHead: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  tipTitle: { ...TypeScale.cardTitle, flex: 1, color: Maple.navy },
  tipText: { ...TypeScale.bodySecondary, color: Maple.body },
});
