/** The global user directory: search, filters, sorting, ticked rows and pages. */
import { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { Growth, Maple, Radii, Space } from '@/constants/maple';
import { PageStrip } from '@/features/command/kit/CmdParts';
import { FormSheet } from '@/features/shared/FormSheet';
import { Card } from '@/features/portal/PortalParts';
import type { IconName } from '@/lib/icons';

import { InitialsDot, personName, StatusChip } from './marks';
import { PickMenu } from './PickMenu';
import type { UsersController } from './controller';
import { countryName, dayYear, DESK_ROWS, directoryRange, type Filter, filtersOf, isFiltered, num, PHONE_ROWS, planName, type Query, ROLE_NAMES, shortSchool, type SortKey, START_QUERY, type UserRow } from './usersGrowth';

/** Long enough after the last letter that a name isn't searched one letter at a time. */
const TYPING_MS = 350;
const ALL = '';

/** The search box, which searches once the person stops typing. */
function SearchBox({ value, placeholder, phone, onSearch }: { value: string; placeholder: string; phone?: boolean; onSearch: (q: string) => void }) {
  const [text, setText] = useState(value);
  const [asked, setAsked] = useState(value);
  if (value !== asked) {
    // The search was changed from outside (cleared): show that.
    setAsked(value);
    setText(value);
  }
  useEffect(() => {
    if (text.trim() === value) return;
    const t = setTimeout(() => {
      setAsked(text.trim());
      onSearch(text.trim());
    }, TYPING_MS);
    return () => clearTimeout(t);
  }, [text, value, onSearch]);
  return (
    <View style={[s.search, phone && s.searchPhone]}>
      <Icon name="search" size={18} color={Maple.navy} />
      <TextInput style={s.searchInput} value={text} onChangeText={setText} placeholder={placeholder} placeholderTextColor={Maple.secondary} maxLength={100} accessibilityLabel="Search accounts" autoCapitalize="none" autoCorrect={false} />
      {text ? (
        <Tap
          label="Clear the search"
          onPress={() => {
            setText('');
            setAsked('');
            onSearch('');
          }}
          hoverStyle={s.fade}>
          <Icon name="close" size={15} color={Maple.secondary} />
        </Tap>
      ) : null}
    </View>
  );
}

const chosenName = (f: Filter, q: Query) => f.options.find((o) => o.value === q[f.key])?.label;
const picksOf = (f: Filter) => [{ key: ALL, label: `All` }, ...f.options.map((o) => ({ key: o.value, label: o.label }))];

function FilterPill({ filter, query, phone, onQuery }: { filter: Filter; query: Query; phone?: boolean; onQuery: (q: Partial<Query>) => void }) {
  const chosen = chosenName(filter, query);
  return (
    <PickMenu label={`${filter.label}: ${chosen ?? 'All'}`} picks={picksOf(filter)} chosen={query[filter.key]} onPick={(k) => onQuery({ [filter.key]: k } as Partial<Query>)}>
      <View style={[s.pill, phone && s.pillPhone, chosen !== undefined && s.pillOn]}>
        <Text style={[s.pillText, phone && s.pillTextPhone]} numberOfLines={1}>
          {phone ? (chosen ?? filter.label) : `${filter.label}: ${chosen ?? 'All'}`}
        </Text>
        <Icon name="chevronDown" size={phone ? 11 : 14} color={Maple.navy} />
      </View>
    </PickMenu>
  );
}

const COLUMNS: readonly { key: SortKey; label: string; style: 'user' | 'role' | 'context' | 'status' | 'country' | 'plan' | 'joined' }[] = [
  { key: 'name', label: 'User', style: 'user' },
  { key: 'role', label: 'Role', style: 'role' },
  { key: 'context', label: 'Context', style: 'context' },
  { key: 'status', label: 'Status', style: 'status' },
  { key: 'country', label: 'Country', style: 'country' },
  { key: 'plan', label: 'Plan', style: 'plan' },
  { key: 'joined', label: 'Joined', style: 'joined' },
];

function SortHead({ column, query, onQuery }: { column: (typeof COLUMNS)[number]; query: Query; onQuery: (q: Partial<Query>) => void }) {
  const on = query.sort === column.key;
  const both = column.key === 'name' || column.key === 'joined';
  const icon: IconName = on && query.dir === 'asc' ? 'chevronUp' : 'chevronDown';
  return (
    <View style={s[column.style]}>
      <Tap
        label={`Sort by ${column.label.toLowerCase()}${on ? `, now ${query.dir === 'asc' ? 'first to last' : 'last to first'}` : ''}`}
        selected={on}
        onPress={() => onQuery({ sort: column.key, dir: on && query.dir === 'asc' ? 'desc' : 'asc' })}
        style={s.headTap}
        hoverStyle={s.fade}>
        <Text style={[s.head, on && s.headOn]}>{column.label}</Text>
        {both && !on ? (
          <View style={s.bothWays}>
            <Icon name="chevronUp" size={9} color={Maple.navy} />
            <Icon name="chevronDown" size={9} color={Maple.navy} />
          </View>
        ) : (
          <Icon name={icon} size={13} color={Maple.navy} />
        )}
      </Tap>
    </View>
  );
}

const ROW_MENU: readonly { key: string; label: string; icon: IconName }[] = [
  { key: 'view', label: 'View account', icon: 'user' },
  { key: 'manage', label: 'Manage access', icon: 'lock' },
  { key: 'trail', label: 'View audit trail', icon: 'doc' },
];

export type RowAsk = 'view' | 'manage' | 'trail';

interface DirectoryProps {
  u: UsersController;
  picked: ReadonlySet<number>;
  onPicked: (ids: ReadonlySet<number>) => void;
  onAsk: (id: number, what: RowAsk) => void;
  onExportPicked: () => void;
}

function Row({ row, open, ticked, onTick, onAsk }: { row: UserRow; open: boolean; ticked: boolean; onTick: () => void; onAsk: (what: RowAsk) => void }) {
  return (
    <View style={[s.row, s.line, open && s.rowOpen]}>
      <Tap role="checkbox" label={`Choose ${personName(row)}`} checked={ticked} onPress={onTick} style={[s.box, ticked && s.boxOn]}>
        {ticked ? <Icon name="tick" size={13} color={Maple.white} /> : null}
      </Tap>
      <Tap label={`${personName(row)}, ${ROLE_NAMES[row.role]}, ${row.school || 'no school'}. Open the account`} selected={open} onPress={() => onAsk('view')} style={s.rowTap} hoverStyle={s.fade}>
        <View style={[s.user, s.userCell]}>
          <InitialsDot id={row.id} name={personName(row)} size={33} />
          <View style={s.fill}>
            <Text style={s.name} numberOfLines={1}>
              {personName(row)}
            </Text>
            <Text style={s.email} numberOfLines={1}>
              {row.email}
            </Text>
          </View>
        </View>
        <View style={s.role}>
          <View style={s.roleChip}>
            <Text style={s.cell} numberOfLines={1}>{ROLE_NAMES[row.role]}</Text>
          </View>
        </View>
        <Text style={[s.cell, s.context]} numberOfLines={1}>
          {row.school || 'Independent'}
        </Text>
        <View style={s.status}>
          <StatusChip status={row.status} dot />
        </View>
        <Text style={[s.cell, s.country]} numberOfLines={1}>
          {countryName(row.country)}
        </Text>
        <Text style={[s.cell, s.plan]} numberOfLines={1}>
          {planName(row)}
        </Text>
        <Text style={[s.cell, s.joined]}>{dayYear(row.joined)}</Text>
      </Tap>
      <PickMenu label={`Actions for ${personName(row)}`} picks={ROW_MENU} onPick={(k) => onAsk(k as RowAsk)}>
        <View style={s.more}>
          <Icon name="more" size={18} color={Maple.navy} />
        </View>
      </PickMenu>
    </View>
  );
}

function Nobody({ query, onQuery }: { query: Query; onQuery: (q: Partial<Query>) => void }) {
  return (
    <View style={s.nobody}>
      <Text style={s.name}>{isFiltered(query) ? 'No account matches' : 'No accounts yet'}</Text>
      {isFiltered(query) ? (
        <Tap label="Clear the search and filters" onPress={() => onQuery(START_QUERY)} style={s.clear} hoverStyle={s.hover}>
          <Text style={s.pillText}>Clear the search and filters</Text>
        </Tap>
      ) : null}
    </View>
  );
}

const without = (ids: ReadonlySet<number>, id: number) => new Set([...ids].filter((x) => x !== id));

export function DeskDirectory({ u, picked, onPicked, onAsk, onExportPicked }: DirectoryProps) {
  const { page, query, setQuery } = u;
  const all = page.results.length > 0 && page.results.every((r) => picked.has(r.id));
  const tickAll = () => onPicked(all ? new Set([...picked].filter((id) => !page.results.some((r) => r.id === id))) : new Set([...picked, ...page.results.map((r) => r.id)]));
  return (
    <Card style={s.card}>
      <View style={s.intro}>
        <Text style={s.title}>Global user directory</Text>
        <Text style={s.sub}>All users across institutions. Use search and filters to find and manage accounts.</Text>
      </View>
      <View style={s.tools}>
        <View style={s.fill}>
          <SearchBox value={query.q} placeholder="Search name, email, ID or school..." onSearch={u.search} />
        </View>
        {filtersOf(page.countries).map((f) => (
          <FilterPill key={f.key} filter={f} query={query} onQuery={setQuery} />
        ))}
      </View>
      <View style={[s.row, s.headRow]}>
        <Tap role="checkbox" label="Choose everyone on this page" checked={all} onPress={tickAll} style={[s.box, s.boxQuiet, all && s.boxOn]}>
          {all ? <Icon name="tick" size={13} color={Maple.white} /> : null}
        </Tap>
        <View style={s.rowTap}>
          {COLUMNS.map((c) => (
            <SortHead key={c.key} column={c} query={query} onQuery={setQuery} />
          ))}
        </View>
        <View style={s.more} />
      </View>
      <View style={u.loading && s.fade}>
        {page.results.map((r) => (
          <Row key={r.id} row={r} open={r.id === u.person?.id} ticked={picked.has(r.id)} onTick={() => onPicked(picked.has(r.id) ? without(picked, r.id) : new Set([...picked, r.id]))} onAsk={(what) => onAsk(r.id, what)} />
        ))}
      </View>
      {page.results.length === 0 ? <Nobody query={query} onQuery={setQuery} /> : null}
      <View style={s.foot}>
        {picked.size > 0 ? (
          <View style={s.pickedBar}>
            <Text style={s.name}>{`${num(picked.size)} chosen`}</Text>
            <Tap label="Export the chosen accounts" onPress={onExportPicked} style={s.clear} hoverStyle={s.hover}>
              <Text style={s.pillText}>Export chosen</Text>
            </Tap>
            <Tap label="Choose none" onPress={() => onPicked(new Set())} style={s.clear} hoverStyle={s.hover}>
              <Text style={s.pillText}>Clear</Text>
            </Tap>
          </View>
        ) : null}
        <View style={s.fill}>
          <PageStrip label={`Showing ${directoryRange(page, DESK_ROWS)} of ${num(page.total)} users`} page={page.page} pages={page.pages} onPage={(p) => p <= page.pages && setQuery({ page: p })} />
        </View>
      </View>
    </Card>
  );
}

const PHONE_PILLS = ['role', 'context', 'status', 'plan'];
const SORT_PICKS: readonly { key: string; label: string; sort: SortKey; dir: Query['dir'] }[] = [
  { key: 'recent', label: 'Last signed in', sort: 'recent', dir: 'desc' },
  { key: 'name', label: 'Name, A to Z', sort: 'name', dir: 'asc' },
  { key: 'joined', label: 'Newest first', sort: 'joined', dir: 'desc' },
  { key: 'oldest', label: 'Oldest first', sort: 'joined', dir: 'asc' },
];

/** Every filter, and the order, for the screens with room for only four. */
function FilterSheet({ u, onClose }: { u: UsersController; onClose: () => void }) {
  const { query, setQuery, page } = u;
  const sort = SORT_PICKS.find((x) => x.sort === query.sort && x.dir === query.dir) ?? SORT_PICKS[0];
  return (
    <FormSheet visible title="Filter accounts" onClose={onClose}>
      <View style={s.sheetPills}>
        {filtersOf(page.countries).map((f) => (
          <FilterPill key={f.key} filter={f} query={query} onQuery={setQuery} />
        ))}
        <PickMenu label={`Order: ${sort.label}`} picks={SORT_PICKS} chosen={sort.key} onPick={(k) => { const to = SORT_PICKS.find((x) => x.key === k)!; setQuery({ sort: to.sort, dir: to.dir }); }}>
          <View style={s.pill}>
            <Text style={s.pillText}>{`Order: ${sort.label}`}</Text>
            <Icon name="chevronDown" size={14} color={Maple.navy} />
          </View>
        </PickMenu>
      </View>
      <Text style={s.sub} accessibilityLiveRegion="polite">{`${num(page.total)} ${page.total === 1 ? 'account' : 'accounts'}`}</Text>
      {isFiltered(query) ? (
        <Tap label="Clear the search and filters" onPress={() => setQuery(START_QUERY)} style={[s.clear, s.clearSheet]} hoverStyle={s.hover}>
          <Text style={s.pillText}>Clear the search and filters</Text>
        </Tap>
      ) : null}
    </FormSheet>
  );
}

export function PhoneDirectory({ u, phone, onOpen }: { u: UsersController; phone: boolean; onOpen: (id: number) => void }) {
  const { page, query, setQuery } = u;
  const [filters, setFilters] = useState(false);
  return (
    <Card style={s.phoneCard}>
      <Text style={s.title}>Global user directory</Text>
      <View style={s.phoneTools}>
        <View style={phone ? s.fill : s.tabletSearch}>
          <SearchBox value={query.q} placeholder="Name, ID, phone or school..." phone onSearch={u.search} />
        </View>
        <Tap label="Filters" onPress={() => setFilters(true)} style={s.filters} hoverStyle={s.filtersHover}>
          <Text style={s.filtersText}>Filters</Text>
        </Tap>
      </View>
      <View style={s.phonePills}>
        {filtersOf(page.countries)
          .filter((f) => PHONE_PILLS.includes(f.key))
          .map((f) => (
            <FilterPill key={f.key} filter={f} query={query} phone onQuery={setQuery} />
          ))}
      </View>
      <View style={u.loading && s.fade}>
        {page.results.map((r, i) => (
          <Tap key={r.id} label={`${personName(r)}, ${ROLE_NAMES[r.role]}, ${r.school || 'no school'}. Open the account`} selected={r.id === u.person?.id} onPress={() => onOpen(r.id)} style={[s.phoneRow, i > 0 && s.line]} hoverStyle={s.hover}>
            <InitialsDot id={r.id} name={personName(r)} size={phone ? 34 : 44} phone />
            <View style={s.fill}>
              <Text style={s.phoneName} numberOfLines={1}>
                {personName(r)}
              </Text>
              <Text style={s.phoneSub} numberOfLines={1}>
                {`${ROLE_NAMES[r.role]} · ${shortSchool(r.school)}`}
              </Text>
            </View>
            <View>
              <StatusChip status={r.status} />
            </View>
            <Icon name="chevronRight" size={16} color={Maple.navy} />
          </Tap>
        ))}
      </View>
      {page.results.length === 0 ? <Nobody query={query} onQuery={setQuery} /> : null}
      <View style={[s.phoneFoot, s.line]}>
        <Text style={[s.phoneSub, s.fill]}>{`${directoryRange(page, PHONE_ROWS)} of ${num(page.total)}`}</Text>
        {page.page > 1 ? (
          <Tap label="Previous page" onPress={() => setQuery({ page: page.page - 1 })} style={s.next} hoverStyle={s.hover}>
            <Icon name="arrowLeft" size={14} color={Maple.navy} />
          </Tap>
        ) : null}
        {page.page < page.pages ? (
          <Tap label="Next page" onPress={() => setQuery({ page: page.page + 1 })} style={s.next} hoverStyle={s.hover}>
            <Text style={s.nextText}>Next</Text>
            <Icon name="arrowRight" size={14} color={Maple.navy} />
          </Tap>
        ) : null}
      </View>
      {filters ? <FilterSheet u={u} onClose={() => setFilters(false)} /> : null}
    </Card>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  fade: { opacity: 0.6 },
  hover: { backgroundColor: Maple.blueSoft },
  line: { borderTopWidth: 1, borderTopColor: Maple.border },
  card: { padding: 0, paddingTop: Space.sm, borderRadius: Radii.card },
  intro: { paddingHorizontal: Space.md },
  title: { fontSize: 18, lineHeight: 25, fontWeight: '700', color: Maple.navy, letterSpacing: -0.2 },
  sub: { fontSize: 12.5, lineHeight: 18, color: Maple.secondary },
  tools: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingHorizontal: Space.md, paddingVertical: Space.sm },
  search: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, height: 33, paddingHorizontal: 11, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.surface },
  searchPhone: { height: 38 },
  searchInput: { flex: 1, minWidth: 0, height: '100%', fontSize: 12.5, color: Maple.navy },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 33, paddingHorizontal: 9, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  pillPhone: { gap: 5, minHeight: 32, paddingHorizontal: 9 },
  pillOn: { borderColor: Maple.blue, backgroundColor: Maple.blueSoft },
  pillText: { fontSize: 12, lineHeight: 17, fontWeight: '500', color: Maple.navy },
  pillTextPhone: { fontSize: 12.5, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 37, paddingLeft: Space.md, paddingRight: Space.xs },
  rowOpen: { backgroundColor: Maple.subtle },
  headRow: { minHeight: 27, borderTopWidth: 1, borderTopColor: Maple.border, backgroundColor: Maple.subtle },
  rowTap: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: Space.md },
  box: { width: 17, height: 17, alignItems: 'center', justifyContent: 'center', borderRadius: 4, borderWidth: 1.5, borderColor: Maple.faint, backgroundColor: Maple.surface },
  boxQuiet: { borderColor: Maple.borderStrong },
  boxOn: { borderColor: Maple.blue, backgroundColor: Maple.blue },
  user: { flex: 2.4, minWidth: 0 },
  userCell: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  role: { flex: 1.04, minWidth: 0, alignItems: 'flex-start' },
  context: { flex: 1.96, minWidth: 0 },
  status: { flex: 1, minWidth: 0, alignItems: 'flex-start' },
  country: { flex: 0.85, minWidth: 0 },
  plan: { flex: 0.85, minWidth: 0 },
  joined: { flex: 0.9, minWidth: 0 },
  head: { fontSize: 12.5, lineHeight: 17, fontWeight: '600', color: Maple.navy },
  headOn: { textDecorationLine: 'underline' },
  headTap: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start' },
  bothWays: { gap: -3 },
  name: { fontSize: 12.5, lineHeight: 15, fontWeight: '700', color: Maple.navy },
  email: { fontSize: 11, lineHeight: 15, color: Maple.secondary },
  cell: { fontSize: 12, lineHeight: 17, color: Maple.navy },
  roleChip: { minHeight: 22, justifyContent: 'center', paddingHorizontal: 7, borderRadius: 6, backgroundColor: Growth.chip },
  more: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  nobody: { alignItems: 'center', gap: Space.sm, paddingVertical: Space.xxl, borderTopWidth: 1, borderTopColor: Maple.border },
  clear: { minHeight: 32, justifyContent: 'center', paddingHorizontal: Space.sm, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  clearSheet: { alignSelf: 'flex-start' },
  foot: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.sm, paddingVertical: Space.sm, marginHorizontal: Space.md, borderTopWidth: 1, borderTopColor: Maple.border },
  pickedBar: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  phoneCard: { padding: Space.md, borderRadius: Radii.card, gap: Space.xs },
  phoneTools: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 4 },
  tabletSearch: { width: 270 },
  filters: { height: 34, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 6, backgroundColor: Maple.blue },
  filtersHover: { backgroundColor: Maple.blueHover },
  filtersText: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: Maple.white },
  phonePills: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, paddingTop: 4 },
  phoneRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: 58, paddingVertical: 9 },
  phoneName: { fontSize: 14.5, lineHeight: 19, fontWeight: '600', color: Maple.navy },
  phoneSub: { fontSize: 12.5, lineHeight: 18, color: Maple.secondary },
  phoneFoot: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingTop: 2 },
  next: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 34, paddingHorizontal: 9, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  nextText: { fontSize: 12.5, lineHeight: 17, fontWeight: '600', color: Maple.navy },
  sheetPills: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
});
