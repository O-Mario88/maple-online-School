/**
 * Past Papers (/learn/past-papers) as the designs lay it out. On a desktop: the Library side menu, the
 * Library crumbs, the Exam Resources banner, the mode switcher and My Saved Papers, exam chips, search with
 * Subject / Year / Paper / Board menus and Reset, the papers table, and beside it the learner's record and
 * a Study Tip. On a phone: the banner, My Saved Papers, chips, search with a filter button, the paper
 * cards, Explore More and the learner's record. Downloads wait for Premium's offline learning.
 */
import { router } from 'expo-router';
import { type ReactNode, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { PageScroll } from '@/components/shell/PageScroll';
import { Chip, ChipRow, EmptyState, ErrorText, IconButton, ModeButton, Screen, SearchField, Tap, useShell } from '@/components/ui';
import { Sheet, SheetButton } from '@/components/ui/Sheet';
import { IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { PAPER_LABEL_NAMES } from '@/lib/curriculum/alignment';
import type { IconName } from '@/lib/icons';
import { PAGE_GUTTER, PAGE_MAX_WIDTH } from '@/lib/layout';

import { LibrarySideMenu } from './LibrarySideMenu';
import { PaperCards, PaperTable } from './PastPaperList';
import { ALL_FILTERS, examChips, examLabel, filterOptions, filterRows, type PaperFilters, type PastPaperRow } from './past-papers';
import { PastPapersHero } from './PastPapersHero';
import { ExploreMore, PracticeRecordCards, type PracticeRecord, StudyTip } from './PastPapersSide';

type FilterKey = 'subject' | 'year' | 'paper' | 'board';
const MENUS: readonly { key: FilterKey; label: string; icon?: IconName }[] = [
  { key: 'subject', label: 'Subject' },
  { key: 'year', label: 'Year', icon: 'calendar' },
  { key: 'paper', label: 'Paper', icon: 'layers' },
  { key: 'board', label: 'Board', icon: 'cap' },
];
const SEARCH = 'Search by subject, year or paper';
const RAIL_WIDTH = 340;
const MENU_HEIGHT = 44;

const startPaper = (r: PastPaperRow) => router.push({ pathname: '/learn/paper', params: { id: r.id } });

/** The page's frame: on a desktop the Library side menu runs down the left beside the page's scroll. */
export function PastPapersFrame({ children }: { children: ReactNode }) {
  const { wide } = useShell();
  if (!wide) return <Screen width="wide">{children}</Screen>;
  return (
    <SafeAreaView style={styles.frame} edges={['top', 'right']}>
      <LibrarySideMenu />
      <PageScroll style={styles.grow} contentContainerStyle={styles.frameScroll} keyboardShouldPersistTaps="handled">
        {children}
      </PageScroll>
    </SafeAreaView>
  );
}

interface ViewProps {
  rows: readonly PastPaperRow[];
  /** Loading, an error or "no papers yet": shown under the banner in place of the list. */
  status?: ReactNode;
  /** The learner's own record; absent while it loads or when it could not. */
  record?: PracticeRecord;
  onSave: (row: PastPaperRow) => void;
  /** Opens the file of a paper a teacher uploaded. */
  onRead?: (row: PastPaperRow) => void;
  /** Why the last save, or opening a paper, did not go through. */
  saveError?: string | null;
  /** The subject whose papers were asked for; one with no papers leaves every paper listed. */
  subject?: string;
}

export function PastPapersView({ rows, status, record, onSave, onRead, saveError, subject }: ViewProps) {
  const { wide } = useShell();
  const [tip, setTip] = useState(true);
  const [picked, setF] = useState<PaperFilters>({ ...ALL_FILTERS, subject: subject ?? null });
  const f = picked.subject === null || rows.some((r) => r.subject === picked.subject) ? picked : { ...picked, subject: null };
  const toggleSaved = () => setF((was) => ({ ...was, saved: !was.saved }));
  const saved = rows.filter((r) => r.saved).length;
  const listed = status === undefined;
  const recordCards = listed ? <PracticeRecordCards record={record} rows={rows} savedOnly={f.saved} onSavedOnly={toggleSaved} /> : null;
  return (
    <View style={styles.page}>
      {wide ? <Crumbs /> : null}
      <View style={styles.columns}>
        <View style={styles.main}>
          <PastPapersHero wide={wide} ownToo={rows.some((r) => r.kind === PAPER_LABEL_NAMES.sample || r.kind === PAPER_LABEL_NAMES.maple_practice)} />
          <View style={styles.mode}>
            <ModeButton />
            {listed ? (
              <Tap onPress={toggleSaved} label={`My Saved Papers (${saved})`} selected={f.saved} style={[styles.saved, f.saved && styles.savedOn]} hoverStyle={styles.menuHover}>
                <Icon name={f.saved ? 'bookmarkOn' : 'bookmark'} size={IconSize.inline} color={Maple.blueText} />
                <Text style={styles.savedText}>{`My Saved Papers (${saved})`}</Text>
              </Tap>
            ) : null}
          </View>
          {saveError ? <ErrorText message={saveError} /> : null}
          {status ?? <Papers rows={rows} wide={wide} f={f} setF={setF} onSave={onSave} onRead={onRead} />}
          {wide ? null : recordCards}
        </View>
        {wide ? (
          <View style={styles.rail}>
            {recordCards}
            {tip ? <StudyTip onClose={() => setTip(false)} /> : null}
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

interface PapersProps {
  rows: readonly PastPaperRow[];
  wide: boolean;
  f: PaperFilters;
  setF: (update: (was: PaperFilters) => PaperFilters) => void;
  onSave: (row: PastPaperRow) => void;
  onRead?: (row: PastPaperRow) => void;
}

function Papers({ rows, wide, f, setF, onSave, onRead }: PapersProps) {
  const [menu, setMenu] = useState<FilterKey | 'all' | null>(null);
  const options = useMemo(() => filterOptions(rows), [rows]);
  const shown = useMemo(() => filterRows(rows, f), [rows, f]);
  const choices: Record<FilterKey, string[]> = { subject: options.subjects, year: options.years.map(String), paper: options.papers, board: options.boards };
  const choose = (key: FilterKey, value: string | null) => setF((was) => ({ ...was, [key]: key === 'year' && value !== null ? Number(value) : value }));
  const reset = () => setF((was) => ({ ...ALL_FILTERS, exam: was.exam }));
  const openPaper = (r: PastPaperRow) => (r.uploaded !== undefined && onRead ? onRead(r) : startPaper(r));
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
      {shown.length > 0 ? null : f.saved ? (
        <EmptyState icon="bookmark" title="No saved papers here" body="Save a paper with its bookmark to find it here." action={<SheetButton label="Show all papers" onPress={() => setF((was) => ({ ...was, saved: false }))} />} />
      ) : (
        <EmptyState icon="search" title="No papers match" body="Try another subject, year or paper." action={wide ? undefined : <SheetButton label="Reset" onPress={reset} />} />
      )}
      {shown.length === 0 ? null : wide ? <PaperTable rows={shown} onStart={openPaper} onSave={onSave} /> : <PaperCards rows={shown} onStart={openPaper} onSave={onSave} />}
      {wide ? null : <ExploreMore onExplore={setMenu} />}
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

const styles = StyleSheet.create({
  frame: { flex: 1, flexDirection: 'row', backgroundColor: Maple.canvas },
  frameScroll: { width: '100%', maxWidth: PAGE_MAX_WIDTH, alignSelf: 'center', paddingHorizontal: PAGE_GUTTER, paddingTop: Space.xl, paddingBottom: Space.huge },
  page: { gap: Space.md },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.xl },
  main: { flex: 1, minWidth: 0, gap: Space.md },
  rail: { width: RAIL_WIDTH, gap: Space.md },
  mode: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.xs },
  saved: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: MENU_HEIGHT, paddingHorizontal: Space.xs, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.blueLine, backgroundColor: Maple.surface },
  savedOn: { backgroundColor: Maple.blueSelected },
  savedText: { ...TypeScale.label, color: Maple.blueText },
  crumbs: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  crumbLink: { ...TypeScale.label, color: Maple.body },
  crumbHover: { opacity: 0.7 },
  crumbHere: { ...TypeScale.label, color: Maple.navy, fontWeight: '600' },
  papers: { gap: Space.md },
  toolbar: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.xs },
  searchWide: { flexGrow: 1, flexBasis: 200, maxWidth: 420 },
  grow: { flex: 1 },
  menu: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, height: MENU_HEIGHT, paddingHorizontal: Space.sm, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  menuHover: { backgroundColor: Maple.subtle },
  menuText: { ...TypeScale.label, color: Maple.navy },
  reset: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, height: MENU_HEIGHT, paddingHorizontal: Space.sm, borderRadius: Radii.control },
  resetText: { ...TypeScale.label, color: Maple.blueText },
  group: { gap: Space.xs },
  groupTitle: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  option: { paddingHorizontal: Space.md, paddingVertical: Space.xs, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border },
  optionOn: { borderColor: Maple.blue, backgroundColor: Maple.blueSelected },
  optionText: { ...TypeScale.label, color: Maple.body },
  optionTextOn: { color: Maple.blueText },
});
