/** The Subject Matrix tab: the school's subjects down the side, a class or a level across, and how each takes them. */
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Maple, Space, TypeScale } from '@/constants/maple';
import { MiniBtn, Pager, Search } from '@/features/school/kit/AdminKit';

import { type LevelChoice, matrix, type Structure } from './structure';
import { CellPill, Grid, type GridColumn, LevelChips, StandingPill } from './StructureParts';

const CLASS_COLUMN = 80;
const LEVEL_COLUMN = 148;
const DEPARTMENT_COLUMN = 104;
const PERIODS_COLUMN = 96;
const STATUS_COLUMN = 124;
/** The least room the subject's name and code need: two lines for the longest. */
const NAME_COLUMN = 168;

interface MatrixProps {
  s: Structure;
  level: LevelChoice;
  onLevel: (v: LevelChoice) => void;
  /** Opens the form that takes up a subject the level doesn't offer yet. */
  onMap: () => void;
  onSubject: (id: number) => void;
  phone?: boolean;
}

export function StructureMatrix({ s, level, onLevel, onMap, onSubject, phone }: MatrixProps) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const m = useMemo(() => matrix(s, { level, query, page }), [s, level, query, page]);
  const pick = (v: LevelChoice) => {
    setPage(1);
    onLevel(v);
  };
  const find = (v: string) => {
    setPage(1);
    setQuery(v);
  };
  const columns: GridColumn[] = [
    { title: 'Subject & Code', flex: 1 },
    { title: 'Department', width: DEPARTMENT_COLUMN },
    ...m.columns.map((c) => ({ title: c.name, width: level === 'all' ? LEVEL_COLUMN : CLASS_COLUMN })),
    { title: 'Periods/Wk', width: PERIODS_COLUMN },
    { title: `${s.school.country === 'KE' ? 'CBE' : 'CBC'} Status`, width: STATUS_COLUMN },
  ];
  // Every column but the subject's keeps its width: the subject takes the rest, and a card too narrow for it scrolls
  // the table sideways.
  const fixed = columns.reduce((sum, c) => sum + (c.width ?? 0), 0);
  return (
    <View style={st.tab}>
      <View style={[st.bar, phone && st.barPhone]}>
        <LevelChips levels={s.levels} value={level} onChange={pick} />
        <View style={[st.tools, phone && st.toolsPhone]}>
          <Search placeholder="Search" value={query} onChange={find} style={phone ? st.searchPhone : st.search} />
          <MiniBtn label="Map Subject" icon="plus" onPress={onMap} />
        </View>
      </View>
      <Grid
        columns={columns}
        minWidth={fixed + NAME_COLUMN}
        fit
        empty={query ? 'No subject matches your search.' : 'No subjects are mapped to these classes yet. Use Map Subject to add one.'}
        rows={m.rows.map((r) => ({
          key: String(r.id),
          label: `${r.title}. Open to change it`,
          onPress: () => onSubject(r.id),
          cells: [r.title, r.department, ...r.cells.map((c) => <CellPill key={c.id} status={c.status} />), <Text key="periods" style={st.periods}>{r.periods}</Text>, <StandingPill key="standing" standing={r.standing.key} label={r.standing.label} />],
        }))}
      />
      <Pager pages={m.pages} page={m.page} onPage={setPage} label={m.footer} />
    </View>
  );
}

const st = StyleSheet.create({
  tab: { gap: Space.md },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.sm, flexWrap: 'wrap' },
  barPhone: { flexDirection: 'column', alignItems: 'stretch', flexWrap: 'nowrap' },
  tools: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  toolsPhone: { justifyContent: 'space-between' },
  search: { width: 180 },
  searchPhone: { flex: 1 },
  periods: { ...TypeScale.bodySecondary, color: Maple.body },
});
