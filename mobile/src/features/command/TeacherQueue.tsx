/**
 * Maple Command › Teacher Verification Queue (/command/trust-queue) on real applications, drawn like the
 * design's Trust, Safety & Teacher Verification Queue: counts, tabs, a searchable table and the applicant
 * panel on a desk; counts, tabs and cards that open the review on a phone. What Maple keeps no record of
 * (AI checks, quality scores, safeguarding screening, trends, exports) is left out.
 */
import { type ReactNode, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { EmptyState, ErrorText, Loading, Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { CheckLine, CmdStat, CountTabs, type Kpi, KpiGrid, OutlineBtn, PageStrip, PersonCell } from '@/features/command/kit/CmdParts';
import { CmdHead } from '@/features/command/kit/CommandFrame';
import { Card, Pill } from '@/features/portal/PortalParts';
import { Cell, type Column, DataTable, PageHead, Search } from '@/features/school/kit/AdminKit';

import { countryName, LEVELS, labelsOf } from '../public/for-teachers/apply/application';
import { useApplicationQueue } from './teacher-applications-api';
import { dayOf, documentChecks, matchesQuery, QUEUE_TABS, type QueueTabKey, queueCounts, rowsFor, STATUS_PILL, type Summary, timeOf } from './teacher-queue';
import { ApplicantPanel, photoLink } from './TeacherQueuePanel';

const PER_PAGE = 10;
const SIDE_WIDTH = 366;
const SEARCH = 'Search by name, email, country or subject';
const pillSize = TypeScale.meta.fontSize - 1.5;

/** The lists, the tab, the search, the page and the application open in the panel. */
function useTeacherQueue() {
  const submitted = useApplicationQueue('submitted');
  const approved = useApplicationQueue('approved');
  const declined = useApplicationQueue('declined');
  const lists = useMemo(() => ({ submitted: submitted.data, approved: approved.data, declined: declined.data }), [submitted.data, approved.data, declined.data]);
  const [tab, setTab] = useState<QueueTabKey>('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<number | null>(null);
  const counts = queueCounts(lists);
  const shown = rowsFor(tab, lists).filter((r) => matchesQuery(r, query));
  const pages = Math.max(1, Math.ceil(shown.length / PER_PAGE));
  const at = Math.min(page, pages);
  const listed = tab === 'all' ? [submitted, approved, declined] : [{ submitted, approved, declined }[tab]];
  return {
    counts,
    tab,
    setTab: (k: QueueTabKey) => {
      setTab(k);
      setPage(1);
    },
    query,
    setQuery: (text: string) => {
      setQuery(text);
      setPage(1);
    },
    page: at,
    pages,
    setPage,
    shown,
    rows: shown.slice((at - 1) * PER_PAGE, at * PER_PAGE),
    open: shown.find((r) => r.user === openId) ?? shown[0] ?? null,
    setOpenId,
    failed: listed.some((q) => q.isError),
    loading: listed.some((q) => !q.isError && !q.data),
  };
}
type Queue = ReturnType<typeof useTeacherQueue>;

function stats(c: Queue['counts']): Kpi[] {
  const share = (n: number) => (c.all ? `${Math.round((n / c.all) * 100)}% of all applications` : undefined);
  return [
    { label: 'Total Applications', value: String(c.all), icon: 'people', tone: 'blue' },
    { label: 'Waiting for Review', value: String(c.submitted), icon: 'clock', tone: 'orange', caption: share(c.submitted) },
    { label: 'Approved', value: String(c.approved), icon: 'check', tone: 'green', caption: share(c.approved) },
    { label: 'Declined', value: String(c.declined), icon: 'close', tone: 'red', caption: share(c.declined) },
  ];
}

function Tabs({ q }: { q: Queue }) {
  return (
    <CountTabs
      tabs={QUEUE_TABS.map((t) => ({ label: t.label, count: q.counts[t.key], tone: t.tone }))}
      active={QUEUE_TABS.find((t) => t.key === q.tab)?.label ?? ''}
      onChange={(l) => q.setTab(QUEUE_TABS.find((t) => t.label === l)?.key ?? 'all')}
      style={s.noWrap}
    />
  );
}

/** Loading, a failure, or nothing to list; null when there are rows to draw. */
function ListState({ q }: { q: Queue }) {
  if (q.failed) return <ErrorText message="Could not load the teacher applications." />;
  if (q.loading) return <Loading label="Loading the teacher applications" />;
  if (q.shown.length === 0) return <EmptyState icon="clipboard" title="No applications here" />;
  return null;
}

function Status({ row }: { row: Summary }) {
  const p = STATUS_PILL[row.status];
  return <Pill label={p.label} tone={p.tone} size={pillSize} />;
}

function DocChecks({ row, size }: { row: Summary; size: number }) {
  return (
    <View style={s.checks}>
      {documentChecks(row.documents).map((k) => (
        <CheckLine key={k.text} state={k.state} text={k.text} size={size} />
      ))}
    </View>
  );
}

const where = (row: Summary) => (row.country ? countryName(row.country) : '');
const pageLabel = (q: Queue) => `Showing ${(q.page - 1) * PER_PAGE + 1}–${Math.min(q.page * PER_PAGE, q.shown.length)} of ${q.shown.length} applications`;

function columns(q: Queue): readonly Column<Summary>[] {
  return [
    { label: '#', width: 22, render: (_, i) => <Cell small>{(q.page - 1) * PER_PAGE + i + 1}</Cell> },
    { label: 'Applicant', flex: 1.45, render: (r) => <PersonCell avatar={photoLink(r.photo_url)} name={r.full_name} sub={where(r)} flag={r.country} size={32} /> },
    {
      label: 'Subjects',
      flex: 1.15,
      render: (r) => (
        <View>
          <Cell small strong>
            {r.subjects.join(', ') || '—'}
          </Cell>
          <Cell small>{labelsOf(LEVELS, r.levels) || '—'}</Cell>
        </View>
      ),
    },
    { label: 'Documents', flex: 1.45, render: (r) => <DocChecks row={r} size={Space.sm - 1} /> },
    { label: 'Status', width: 90, align: 'center', render: (r) => <Status row={r} /> },
    {
      label: 'Submitted',
      width: 92,
      render: (r) => (
        <View>
          <Cell small>{dayOf(r.submitted_at) || '—'}</Cell>
          <Cell small>{timeOf(r.submitted_at)}</Cell>
        </View>
      ),
    },
    { label: 'Actions', width: 84, render: (r) => <OutlineBtn label="Review" spoken={`Review ${r.full_name}`} small onPress={() => q.setOpenId(r.user)} /> },
  ];
}

/** The desk page; `below` follows the queue (the account and school checks). */
export function TeacherQueueDesk({ below }: { below?: ReactNode }) {
  const q = useTeacherQueue();
  return (
    <View style={s.page}>
      <CmdHead icon="verified" title="Teacher Verification Queue" subtitle="Read each teacher's application and documents, then approve them to teach on Maple or decline with a reason they will see." />
      <View style={s.kpis}>
        {stats(q.counts).map((k) => (
          <CmdStat key={k.label} k={k} style={s.grow} />
        ))}
      </View>
      <View style={s.row}>
        <Card style={[s.tableCard, s.grow]}>
          <Tabs q={q} />
          <Search placeholder={SEARCH} value={q.query} onChange={q.setQuery} />
          <ListState q={q} />
          {q.rows.length ? (
            <>
              <DataTable columns={columns(q)} rows={q.rows} rowKey={(r) => String(r.user)} compact onRowPress={(r) => q.setOpenId(r.user)} activeKey={q.open ? String(q.open.user) : undefined} />
              <PageStrip label={pageLabel(q)} page={q.page} pages={q.pages} onPage={q.setPage} />
            </>
          ) : null}
        </Card>
        <View style={s.side}>{q.open ? <ApplicantPanel key={q.open.user} row={q.open} /> : null}</View>
      </View>
      {below}
    </View>
  );
}

function PhoneCard({ row, onOpen }: { row: Summary; onOpen: () => void }) {
  return (
    <Tap label={`Review ${row.full_name}`} hint={`${row.subjects.join(', ')}. ${STATUS_PILL[row.status].label}.`} onPress={onOpen} style={s.card} hoverStyle={s.cardHover}>
      <PersonCell avatar={photoLink(row.photo_url)} name={row.full_name} sub={[where(row), row.subjects.join(', ')].filter(Boolean).join(' • ')} flag={row.country} size={42} />
      <DocChecks row={row} size={Space.sm} />
      <View style={s.cardFoot}>
        <Status row={row} />
        <Text style={[s.meta, s.right]}>{dayOf(row.submitted_at)}</Text>
      </View>
    </Tap>
  );
}

/** The phone page: counts, tabs, search and cards; a card opens the review, Back returns to the list. */
export function TeacherQueuePhone({ below }: { below?: ReactNode }) {
  const q = useTeacherQueue();
  const [reviewing, setReviewing] = useState(false);
  if (reviewing && q.open) {
    return (
      <View style={s.phone}>
        <PageHead title="Review Application" subtitle="The application, its documents and your decision." phone onBack={() => setReviewing(false)} />
        <ApplicantPanel key={q.open.user} row={q.open} phone />
      </View>
    );
  }
  return (
    <View style={s.phone}>
      <PageHead title="Verification Queue" subtitle="Teacher applications waiting for a person to approve or decline them." phone />
      <KpiGrid items={stats(q.counts)} title="Applications" subtitle="Counted from the applications teachers have sent." />
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <Tabs q={q} />
      </ScrollView>
      <Search placeholder={SEARCH} value={q.query} onChange={q.setQuery} />
      <ListState q={q} />
      {q.rows.map((r) => (
        <PhoneCard
          key={r.user}
          row={r}
          onOpen={() => {
            q.setOpenId(r.user);
            setReviewing(true);
          }}
        />
      ))}
      {q.rows.length ? <PageStrip label={`${q.shown.length} applications`} page={q.page} pages={q.pages} onPage={q.setPage} /> : null}
      {below}
    </View>
  );
}

const s = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  noWrap: { flexWrap: 'nowrap' },
  right: { marginLeft: 'auto' },
  page: { gap: Space.md - 2 },
  kpis: { flexDirection: 'row', gap: Space.md - 2 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md - 2 },
  tableCard: { padding: Space.sm, gap: Space.sm - 2 },
  side: { width: SIDE_WIDTH },
  checks: { gap: Space.xxs - 1, paddingVertical: Space.xxs + 2 },
  phone: { gap: Space.sm },
  card: { gap: Space.xs, padding: Space.sm, borderRadius: Radii.panel - 2, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  cardHover: { backgroundColor: Maple.subtle },
  cardFoot: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  meta: { ...TypeScale.meta, color: Maple.body },
});
