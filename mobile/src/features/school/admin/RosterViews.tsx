import { type ReactNode, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Btn, Card, CardHead, IconTile, Pill, UnderTabs } from '@/features/portal/PortalParts';
import { BLUE, BODY, GREEN, LINE, MUTED, NAVY, RED, SOFT, type Tone, WHITE } from '@/features/portal/tokens';
import type { LearnerPlans } from '@/lib/school/learner-plans';
import { type SchoolLearners, useSampleLearners } from '@/lib/school/learners';
import { needsReview, type RosterDesign, statusLabel } from '@/lib/school/roster-import';
import { toast } from '@/lib/toast';
import type { RosterRow, RosterStatus } from '@/mock/school-admin';

import { AdminDesk, type AdminMe, AdminPhone, Cell, type Column, DataTable, ListCard, ListRow, MiniBtn, PageHead, Search, Segments, StatusCell, Steps, useSelection } from '../kit/AdminKit';
import { Donut, DonutLabel } from '../kit/Charts';
import { SchoolLearnersCard } from './SchoolLearners';
import { filtered, filterLabel, NO_FILTER, type RosterFilter, RosterFilters, RowMenu } from './RosterMenus';
import { Maple, Radii } from '@/constants/maple';
import { Palette } from '@/constants/palette';

type Roster = RosterDesign;

/** What the Roster Manager draws: the person in the frame and the import. Design builds pass the sample school admin. */
export interface RosterData {
  me: AdminMe;
  roster: Roster;
  /** Learners in your school, in design builds; the real page passes the card on the API instead. */
  schoolLearners?: SchoolLearners & Pick<LearnerPlans, 'plans'>;
}

/** Design builds: the learners card on the sample. */
function SampleLearners({ sample, phone = false }: { sample: SchoolLearners & Pick<LearnerPlans, 'plans'>; phone?: boolean }) {
  const desk = useSampleLearners(sample, sample.plans);
  return <SchoolLearnersCard desk={desk} phone={phone} print={(badges) => toast(`A sheet of ${badges.length === 1 ? '1 badge' : `${badges.length} badges`} to print is saved.`)} />;
}

/**
 * The page on the real API (lib/school/roster-import): each control goes to it. Without it (design builds), the
 * controls work on the sample as before.
 */
export interface RosterLive {
  /** Whom the open import lists, and whether there is one. */
  audience: string;
  hasImport: boolean;
  /** Choose a file and upload it; true once it is the open import. */
  upload: (audience: string) => Promise<boolean>;
  setMapping: (mapping: readonly string[]) => void;
  resetMapping: () => void;
  fixEmail: (n: number, email: string) => void;
  remove: (rows: readonly number[]) => void;
  importRows: (rows: readonly number[]) => void;
  claimCodes: (send: 'print' | 'sms', rows: readonly number[]) => void;
  downloadTemplate: (name: string) => void;
  downloadTemplates: () => void;
  exportErrors: (rows: readonly RosterRow[]) => void;
  history: () => void;
  addIndividual: (audience: string) => void;
  /** Edit a row's details by hand (a row's ⋮ menu). */
  editRow: (row: RosterRow) => void;
}

const AUDIENCES = ['Students', 'Teachers', 'Parents'] as const;
const STATUS_TONE: Readonly<Record<RosterStatus, Tone>> = { Ready: 'green', 'Missing email': 'red', 'Needs fixing': 'red', Duplicate: 'orange' };
const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

/** The import's working state: edited rows, the review tab and what's ticked. */
function useImport(r: Roster, live?: RosterLive) {
  const [sample, setRows] = useState<readonly RosterRow[]>(r.rows);
  // On the API the rows are the import as it stands; a design build edits its copy of the sample.
  const rows = live ? r.rows : sample;
  const [tab, setTab] = useState('All');
  const [selected, toggle, clear] = useSelection();
  const fixEmail = (n: number, email: string) =>
    live ? live.fixEmail(n, email) : setRows((prev) => prev.map((x) => (x.n === n ? { ...x, email, status: x.status === 'Missing email' && isEmail(email) ? 'Ready' : x.status } : x)));
  const remove = (keys: ReadonlySet<string>) => (live ? live.remove([...keys].map(Number)) : setRows((prev) => prev.filter((x) => !keys.has(String(x.n)))));
  const fixed = live ? 0 : r.rows.filter((x) => x.status === 'Missing email').length - rows.filter((x) => x.status === 'Missing email').length;
  const counts = { ready: r.summary.ready + fixed, review: r.summary.review - fixed, duplicates: r.summary.duplicates };
  const shown = rows.filter((x) => (tab === 'All' ? true : tab === 'Ready' ? x.status === 'Ready' : tab === 'Needs Review' ? needsReview(x) : x.status === 'Duplicate'));
  return { rows, shown, tab, setTab, selected, toggle, clear, fixEmail, remove, counts };
}

/** The drop zone: drag a spreadsheet here or choose a file, with the three templates under it. */
function DropZone({ r, onChoose, onTemplate, phone = false }: { r: Roster; onChoose: () => void; onTemplate?: (name: string) => void; phone?: boolean }) {
  return (
    <View style={[styles.drop, phone ? styles.dropPhone : styles.dropDesk]}>
      <Icon name="cloudUpload" size={phone ? 48 : 54} color={BLUE} />
      <Text style={styles.dropTitle}>Drag & drop your Excel or CSV file</Text>
      <Text style={styles.dropLink}>{phone ? 'or tap to browse' : 'or click to browse'}</Text>
      <Text style={styles.dropNote}>Supports XLSX, CSV (Max 20MB)</Text>
      <Btn label="Choose File" onPress={onChoose} height={phone ? 50 : 46} style={styles.choose} />
      {phone ? null : (
        <View style={styles.templates}>
          {r.templates.map((t) => (
            <Pressable key={t} style={styles.template} onPress={() => (onTemplate ? onTemplate(t) : toast(`Downloading ${t}…`))} accessibilityRole="button" accessibilityLabel={`Download ${t}`}>
              <Icon name="download" size={17} color={BLUE} />
              <Text style={styles.templateText}>{t}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

/** The import summary ring: ready, needs review, duplicates and missing data. */
function Summary({ r, counts, onContinue }: { r: Roster; counts: { ready: number; review: number; duplicates: number }; onContinue: () => void }) {
  const items = [
    { label: 'Ready to import', value: counts.ready, color: Maple.successText },
    { label: 'Need review', value: counts.review, color: Maple.warning },
    { label: 'Duplicates', value: counts.duplicates, color: Maple.error },
    { label: 'Missing required data', value: r.summary.missing, color: Maple.muted },
  ];
  return (
    <View style={styles.summary}>
      <View style={styles.summaryRow}>
        <Donut slices={items.filter((i) => i.value > 0).map((i) => ({ value: i.value, color: i.color }))} size={124} stroke={16}>
          <DonutLabel value={String(r.summary.total)} caption="Total Rows" size={22} />
        </Donut>
        <View style={styles.summaryLegend}>
          {items.map((i) => (
            <View key={i.label} style={styles.legendRow}>
              <View style={[styles.dot, { backgroundColor: i.color }]} />
              <Text style={styles.legendText}>
                <Text style={styles.legendNum}>{i.value}</Text>
                {` ${i.label}`}
              </Text>
            </View>
          ))}
        </View>
      </View>
      <Btn label="Review & Continue" iconRight="arrowRight" onPress={onContinue} height={46} />
    </View>
  );
}

/**
 * A contact field as one audience reads it. Maple keeps a row's phone and email under "Parent Phone" and "Parent
 * Email", as the design labels them for a student import; for teachers they are the teacher's own.
 */
export function contactLabel(field: string, audience: string | null): string {
  if (audience !== 'Teachers') return field;
  return field === 'Parent Phone' ? 'Phone' : field === 'Parent Email' ? 'Email' : field;
}

/** Map Columns: each spreadsheet column beside the Maple field it fills. */
function Mapping({ r, live, audience }: { r: Roster; live?: RosterLive; audience: string }) {
  const [sample, setMap] = useState<readonly string[]>(r.mapping.map((m) => m[1]));
  const map = live ? r.mapping.map((m) => m[1]) : sample;
  // On the API a field fills one column at most, so a column moves on to the next field no other column fills.
  const next = (i: number) => {
    const free = (f: string) => f === 'Skip this column' || !map.some((v, k) => k !== i && v === f);
    const start = r.fields.indexOf(map[i]);
    const later = r.fields.map((_, k) => r.fields[(start + 1 + k) % r.fields.length]);
    return later.find(free) ?? map[i];
  };
  return (
    <View style={styles.flex}>
      <Text style={styles.paneTitle}>Map Columns</Text>
      <Text style={styles.paneSub}>{"Match your file columns to the required fields. We'll try to detect them automatically."}</Text>
      <View style={styles.mapTable}>
        <View style={[styles.mapRow, styles.mapHead]}>
          <Text style={[styles.mapHeadText, styles.flex]}>Your File Column</Text>
          <Text style={[styles.mapHeadText, styles.mapField]}>Map to Field</Text>
          <View style={styles.mapTick} />
        </View>
        {r.mapping.map((m, i) => {
          const value = map[i];
          const skip = value === 'Skip this column';
          return (
            <View key={m[0]} style={styles.mapRow}>
              <Text style={[styles.mapCol, styles.flex]}>{m[0]}</Text>
              <Pressable
                style={[styles.mapSelect, styles.mapField]}
                onPress={() =>
                  live
                    ? live.setMapping(map.map((v, k) => (k === i ? next(i) : v)))
                    : setMap((prev) => prev.map((v, k) => (k === i ? r.fields[(r.fields.indexOf(v) + 1) % r.fields.length] : v)))
                }
                accessibilityRole="button"
                accessibilityLabel={`${m[0]} maps to ${contactLabel(value, audience)}. Tap to change`}>
                <Text style={styles.mapValue} numberOfLines={1}>
                  {contactLabel(value, audience)}
                </Text>
                <Icon name="chevronDown" size={14} color={NAVY} />
              </Pressable>
              <View style={styles.mapTick}>
                <View style={[styles.tick, skip && styles.tickOff]}>
                  <Icon name={skip ? 'minus' : 'check'} size={13} color={WHITE} />
                </View>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** A parent email: plain text when valid, a red field to type into when missing. */
function EmailField({ value, onChange, label = 'Parent email' }: { value: string; onChange: (v: string) => void; label?: string }) {
  const [draft, setDraft] = useState(value);
  if (isEmail(value)) {
    return (
      <Text style={styles.td} numberOfLines={1}>
        {value}
      </Text>
    );
  }
  return (
    <TextInput
      style={[styles.emailInput, !isEmail(draft) && styles.emailBad]}
      value={draft}
      onChangeText={(v) => {
        setDraft(v);
        if (isEmail(v)) onChange(v.trim());
      }}
      placeholder="Add parent email"
      placeholderTextColor={Palette.red300}
      autoCapitalize="none"
      keyboardType="email-address"
      accessibilityLabel={label}
    />
  );
}

/** Roster Manager on the desktop reference. */
export function RosterDesk({ a, live, learners }: { a: RosterData; live?: RosterLive; learners?: ReactNode }) {
  const r = a.roster;
  const imp = useImport(r, live);
  const [audience, setAudience] = useState<string>(live?.audience ?? 'Students');
  // Whom the open import is of (the sample's is of students), whichever tab is chosen for the next upload.
  const imported = live?.audience ?? 'Students';
  const [query, setQuery] = useState('');
  // Filters narrows the table to a class and a gender; a row's ⋮ opens its options.
  const [filter, setFilter] = useState<RosterFilter>(NO_FILTER);
  const [filtering, setFiltering] = useState(false);
  const [menuRow, setMenuRow] = useState<RosterRow | null>(null);
  const classes = useMemo(() => [...new Set(imp.rows.map((x) => x.cls).filter(Boolean))].sort(), [imp.rows]);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const kept = filtered(imp.shown, filter);
    return q ? kept.filter((x) => `${x.first} ${x.last} ${statusLabel(x)} ${x.email}`.toLowerCase().includes(q)) : kept;
  }, [imp.shown, query, filter]);
  const rowActions = {
    edit: (x: RosterRow) => (live ? live.editRow(x) : toast(`Edit ${x.first} ${x.last}.`)),
    importRow: (x: RosterRow) => (live ? live.importRows([x.n]) : toast(`Imported ${x.first} ${x.last}.`)),
    remove: (x: RosterRow) => imp.remove(new Set([String(x.n)])),
  };
  const columns: readonly Column<RosterRow>[] = [
    { label: '#', width: 34, render: (x) => <Cell>{x.n}</Cell> },
    { label: 'First Name', flex: 1, render: (x) => <Cell strong>{x.first}</Cell> },
    { label: 'Last Name', flex: 1, render: (x) => <Cell strong>{x.last}</Cell> },
    { label: 'Class', flex: 0.7, render: (x) => <Cell>{x.cls}</Cell> },
    { label: 'Date of Birth', flex: 1.05, render: (x) => <Cell>{x.dob}</Cell> },
    { label: 'Gender', flex: 0.8, render: (x) => <Cell>{x.gender}</Cell> },
    { label: contactLabel('Parent Phone', imported), flex: 1.4, render: (x) => <Cell>{x.phone}</Cell> },
    {
      label: contactLabel('Parent Email', imported),
      flex: 1.9,
      render: (x) => <EmailField key={`${x.n}-${x.status}`} value={x.email} onChange={(v) => imp.fixEmail(x.n, v)} label={imported === 'Teachers' ? 'Email' : undefined} />,
    },
    { label: 'Status', flex: 1.3, render: (x) => <StatusCell label={statusLabel(x)} tone={STATUS_TONE[x.status]} icon={x.status === 'Ready' ? 'check' : 'alert'} /> },
  ];
  const n = imp.selected.size;
  const tabs = [`All (${r.summary.total})`, `Ready to Import (${imp.counts.ready})`, `Needs Review (${imp.counts.review})`, `Duplicates (${imp.counts.duplicates})`];
  const tabKey = (t: string) => (t.startsWith('All') ? 'All' : t.startsWith('Ready') ? 'Ready' : t.startsWith('Needs') ? 'Needs Review' : 'Duplicates');
  return (
    <AdminDesk me={a.me} search="Search students, teachers, classes, or reports..." active="Rosters">
      <PageHead title="Roster Manager" subtitle="Import and manage students, teachers and parents with smart CSV tools." />
      <View style={styles.toolbar}>
        <Segments items={AUDIENCES} active={audience} onChange={setAudience} />
        <View style={styles.flex} />
        <MiniBtn label="Download Templates" icon="download" onPress={() => (live ? live.downloadTemplates() : toast('Student, teacher and parent templates are downloading (CSV).'))} />
        <MiniBtn label="View Import History" icon="doc" onPress={() => (live ? live.history() : toast('3 imports this term: 165 records added, 3 errors fixed.'))} />
        <Btn label="Add Individual" icon="plus" onPress={() => (live ? live.addIndividual(audience) : toast(`Add one ${audience.slice(0, -1).toLowerCase()} by hand.`))} height={44} />
      </View>
      {audience === 'Students' ? (learners ?? (a.schoolLearners ? <SampleLearners sample={a.schoolLearners} /> : null)) : null}
      <Steps steps={r.steps} current={0} />
      <Card style={styles.importCard}>
        <View style={styles.dropCol}>
          <DropZone
            r={r}
            onChoose={() => (live ? void live.upload(audience) : toast(`Choose a CSV or XLSX of ${audience.toLowerCase()}, up to 20 MB.`))}
            onTemplate={live?.downloadTemplate}
          />
        </View>
        <View style={styles.mapWrap}>
          <View style={styles.fileRow}>
            <IconTile icon="doc" tone="green" solid size={40} radius={9} />
            <View style={styles.flex}>
              <Text style={styles.fileName}>{r.file.name}</Text>
              <Text style={styles.fileMeta}>{`${r.file.size}  •  ${r.file.rows} rows`}</Text>
            </View>
            <MiniBtn label="Change File" onPress={() => (live ? void live.upload(audience) : toast('Choose another file to replace this one.'))} />
          </View>
          <View style={styles.panes}>
            <View style={styles.mapPane}>
              <Mapping r={r} live={live} audience={imported} />
            </View>
            <View style={styles.sumPane}>
              <View style={styles.sumHead}>
                <Text style={styles.paneTitle}>Import Summary</Text>
                <Pressable onPress={() => (live ? live.resetMapping() : toast('Mapping reset to the columns we detected.'))} accessibilityRole="button" accessibilityLabel="Reset Mapping">
                  <Text style={styles.reset}>Reset Mapping</Text>
                </Pressable>
              </View>
              <Summary r={r} counts={imp.counts} onContinue={() => imp.setTab('Needs Review')} />
            </View>
          </View>
        </View>
      </Card>
      <Card style={styles.reviewCard}>
        <CardHead
          title="Review & Fix Records"
          subtitle="Check for errors, fix them directly, and choose which records to import."
          right={
            <View style={styles.reviewTools}>
              <Search placeholder="Search by name or error..." value={query} onChange={setQuery} style={styles.reviewSearch} />
              <MiniBtn label={filterLabel(filter)} icon="filter" onPress={() => setFiltering(true)} />
              <MiniBtn label="Export Errors" icon="download" onPress={() => (live ? live.exportErrors(imp.rows) : toast(`Exported ${imp.counts.review + imp.counts.duplicates} rows with errors (CSV).`))} />
            </View>
          }
        />
        <UnderTabs items={tabs} active={tabs.find((t) => tabKey(t) === imp.tab) ?? tabs[0]} onChange={(t) => imp.setTab(tabKey(t))} size={14} />
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(x) => String(x.n)}
          check
          menu
          selected={imp.selected}
          onToggle={imp.toggle}
          onMenu={setMenuRow}
        />
        {filtering ? (
          <RosterFilters
            classes={classes}
            value={filter}
            onClose={() => setFiltering(false)}
            onApply={(f) => {
              setFilter(f);
              setFiltering(false);
            }}
          />
        ) : null}
        {menuRow ? <RowMenu row={menuRow} actions={rowActions} onClose={() => setMenuRow(null)} /> : null}
        <View style={styles.footer}>
          <Text style={styles.footerText}>{`${n} of ${r.summary.total} selected`}</Text>
          <View style={styles.flex} />
          <MiniBtn
            label="Remove Selected"
            icon="trash"
            tone="red"
            onPress={() => {
              if (!n) return toast('Tick the rows to remove first.');
              imp.remove(imp.selected);
              imp.clear();
              if (!live) toast(`Removed ${n} rows from this import.`);
            }}
          />
          <MiniBtn label="Print QR Codes" icon="qr" onPress={() => (live ? live.claimCodes('print', []) : toast(`Printing Parent Claim QR codes for ${n || r.summary.ready} families…`))} />
          <MiniBtn label="Send via SMS" icon="chat" onPress={() => (live ? live.claimCodes('sms', []) : toast(`Parent claim codes sent by SMS to ${n || r.summary.ready} parents.`))} />
          <Btn
            label="Import Selected"
            onPress={() => {
              if (!n) return toast('Tick the rows you want to import.');
              if (live) live.importRows([...imp.selected].map(Number));
              else toast(`Imported ${n} ${audience.toLowerCase()}.`);
              imp.clear();
            }}
            height={44}
            style={n ? undefined : styles.disabled}
          />
        </View>
      </Card>
    </AdminDesk>
  );
}

/** A record as a phone card: name, class, contact and its status; a missing email can be typed in place. */
function RecordCard({ x, onFix }: { x: RosterRow; onFix: (email: string) => void }) {
  return (
    <View style={styles.record}>
      <View style={styles.recordHead}>
        <Text style={styles.recordName}>{`${x.first} ${x.last}`}</Text>
        <StatusCell label={statusLabel(x)} tone={STATUS_TONE[x.status]} icon={x.status === 'Ready' ? 'check' : 'alert'} />
      </View>
      <Text style={styles.recordMeta}>{`${x.cls}  •  ${x.gender}  •  ${x.dob}`}</Text>
      <Text style={styles.recordMeta}>{x.phone}</Text>
      <EmailField key={x.status} value={x.email} onChange={onFix} />
    </View>
  );
}

/** The phone reference: audience tabs, the drop zone, templates, recent imports and quick actions. */
export function RosterPhone({ a, live, learners }: { a: RosterData; live?: RosterLive; learners?: ReactNode }) {
  const r = a.roster;
  const imp = useImport(r, live);
  const [audience, setAudience] = useState<string>(live?.audience ?? 'Students');
  // The phone opens on the drop zone, as the design does; Import Roster shows the open import.
  const [loaded, setLoaded] = useState(false);
  // On the API, choosing a file uploads it; the import shows once the API has it.
  const choose = () => (live ? void live.upload(audience).then((ok) => ok && setLoaded(true)) : setLoaded(true));
  const ready = imp.rows.filter((x) => x.status === 'Ready').map((x) => x.n);
  const recentTone = (s: string): Tone => (s.includes('errors') ? 'orange' : 'green');
  return (
    <AdminPhone me={a.me}>
      <PageHead title="Roster Manager" subtitle="Import and manage students, teachers and parents." phone />
      <Segments items={AUDIENCES} active={audience} onChange={setAudience} stretch />
      {audience === 'Students' ? (learners ?? (a.schoolLearners ? <SampleLearners sample={a.schoolLearners} phone /> : null)) : null}
      {loaded ? (
        <>
          <Card style={styles.phoneCard}>
            <View style={styles.fileRow}>
              <IconTile icon="doc" tone="green" solid size={40} radius={9} />
              <View style={styles.flex}>
                <Text style={styles.fileName} numberOfLines={1}>
                  {r.file.name}
                </Text>
                <Text style={styles.fileMeta}>{`${r.file.rows} rows  •  columns matched`}</Text>
              </View>
              <Pressable onPress={() => setLoaded(false)} accessibilityRole="button" accessibilityLabel="Change file" hitSlop={8}>
                <Text style={styles.reset}>Change</Text>
              </Pressable>
            </View>
            <Summary r={r} counts={imp.counts} onContinue={() => imp.setTab('Needs Review')} />
          </Card>
          <Segments items={['All', 'Ready', 'Needs Review', 'Duplicates']} active={imp.tab} onChange={imp.setTab} size={13} stretch />
          {imp.shown.map((x) => (
            <RecordCard key={x.n} x={x} onFix={(v) => imp.fixEmail(x.n, v)} />
          ))}
          <Btn
            label={`Import ${imp.counts.ready} Ready Records`}
            onPress={() => (live ? live.importRows(ready) : toast(`Imported ${imp.counts.ready} ${audience.toLowerCase()}. Parent claim codes are ready to send.`))}
            height={54}
          />
        </>
      ) : (
        <>
          <DropZone r={r} onChoose={choose} phone />
          <Card style={styles.phoneCard}>
            <Text style={styles.paneTitleLarge}>Or download template</Text>
            <Pressable style={styles.templatePhone} onPress={() =>
                live ? live.downloadTemplate(`${audience.slice(0, -1)} Roster Template (CSV)`) : toast(`Downloading the ${audience.slice(0, -1)} Roster Template (CSV)…`)
              } accessibilityRole="button" accessibilityHint="Downloads the roster template">
              <Icon name="download" size={22} color={BLUE} />
              <Text style={styles.templateTextLarge}>{`${audience.slice(0, -1)} Roster Template (CSV)`}</Text>
            </Pressable>
          </Card>
        </>
      )}
      <ListCard title="Recent Imports" onAll={() => (live ? live.history() : toast('3 imports this term.'))}>
        {r.recent.map((x, i) => (
          <ListRow
            key={x.name}
            last={i === r.recent.length - 1}
            lead={<IconTile icon="doc" tone="green" size={40} radius={10} />}
            title={x.name}
            body={x.when}
            right={
              <View style={styles.recentRight}>
                <Pill label={x.status} tone={recentTone(x.status)} size={11.5} />
                <Text style={[styles.recentDetail, recentTone(x.status) === 'orange' && styles.recentError]}>{x.detail}</Text>
              </View>
            }
          />
        ))}
      </ListCard>
      <Card style={styles.quick}>
        <View style={styles.quickHead}>
          <Icon name="plus" size={20} color={BLUE} />
          <Text style={styles.quickTitle}>Quick Actions</Text>
        </View>
        <View style={styles.quickRow}>
          {[
            { label: 'Import Roster', icon: 'upload' as const, run: () => (live?.hasImport ? setLoaded(true) : choose()) },
            { label: 'Print QR Codes', icon: 'qr' as const, run: () => (live ? live.claimCodes('print', []) : toast(`Printing Parent Claim QR codes for ${r.summary.ready} families…`)) },
            { label: 'Send via SMS', icon: 'chat' as const, run: () => (live ? live.claimCodes('sms', []) : toast(`Parent claim codes sent by SMS to ${r.summary.ready} parents.`)) },
          ].map((q) => (
            <Pressable key={q.label} style={styles.quickTile} onPress={q.run} accessibilityRole="button" accessibilityLabel={q.label}>
              <Icon name={q.icon} size={30} color={BLUE} />
              <Text style={styles.quickText} numberOfLines={2}>
                {q.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </Card>
    </AdminPhone>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  disabled: { opacity: 0.45 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 18 },
  importCard: { flexDirection: 'row', gap: 16, marginTop: 18, padding: 14 },
  dropCol: { width: 290 },
  mapWrap: { flex: 1, minWidth: 0, gap: 14 },
  drop: { alignItems: 'center', gap: 6, padding: 18, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: Maple.blueLine, backgroundColor: Maple.blueSoft },
  dropDesk: { flex: 1 },
  dropPhone: { paddingVertical: 26, backgroundColor: WHITE },
  dropTitle: { marginTop: 8, fontSize: 16.5, fontWeight: '700', color: NAVY, textAlign: 'center' },
  dropLink: { fontSize: 14.5, color: BLUE },
  dropNote: { marginTop: 6, fontSize: 13.5, color: BODY },
  choose: { alignSelf: 'stretch', marginTop: 12 },
  templates: { alignSelf: 'stretch', marginTop: 12, gap: 6 },
  template: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingHorizontal: 12, borderRadius: 10, backgroundColor: WHITE, borderWidth: 1, borderColor: LINE },
  templatePhone: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  templateText: { flex: 1, fontSize: 13, color: BLUE },
  templateTextLarge: { flex: 1, fontSize: 16, color: BLUE },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 12, borderBottomWidth: 1, borderColor: LINE },
  fileName: { fontSize: 15.5, fontWeight: '700', color: NAVY },
  fileMeta: { marginTop: 2, fontSize: 13, color: BODY },
  panes: { flexDirection: 'row', gap: 16 },
  mapPane: { flex: 1.45, minWidth: 0 },
  sumPane: { flex: 1, minWidth: 0, gap: 10, paddingLeft: 16, borderLeftWidth: 1, borderColor: LINE },
  paneTitle: { fontSize: 16, fontWeight: '800', color: NAVY },
  paneTitleLarge: { fontSize: 17, fontWeight: '700', color: NAVY },
  paneSub: { marginTop: 3, marginBottom: 10, fontSize: 12.5, color: BODY },
  mapTable: { borderRadius: 10, borderWidth: 1, borderColor: LINE, overflow: 'hidden' },
  mapRow: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 40, paddingHorizontal: 10, borderBottomWidth: 1, borderColor: LINE },
  mapHead: { backgroundColor: Maple.blueSoft },
  mapHeadText: { fontSize: 13, fontWeight: '600', color: NAVY },
  mapCol: { fontSize: 13.5, color: NAVY },
  mapField: { width: 160 },
  mapSelect: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 30, paddingHorizontal: 10, borderRadius: 7, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  mapValue: { flex: 1, fontSize: 13, color: NAVY },
  mapTick: { width: 24, alignItems: 'center' },
  tick: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: GREEN },
  tickOff: { backgroundColor: MUTED },
  sumHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  reset: { fontSize: 13.5, fontWeight: '600', color: BLUE },
  summary: { gap: 16 },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  summaryLegend: { flex: 1, minWidth: 0, gap: 10 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 11, height: 11, borderRadius: 6 },
  legendText: { flex: 1, fontSize: 13, color: BODY },
  legendNum: { fontWeight: '700', color: NAVY },
  reviewCard: { gap: 14, marginTop: 18 },
  reviewTools: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  reviewSearch: { width: 240 },
  td: { fontSize: 13.5, color: BODY },
  emailInput: { height: 32, paddingVertical: 0, paddingHorizontal: 10, borderRadius: 7, borderWidth: 1, borderColor: LINE, fontSize: 13, color: NAVY, backgroundColor: WHITE },
  emailBad: { borderColor: Palette.red300b, backgroundColor: Maple.errorSoft },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 4 },
  footerText: { fontSize: 14, color: BODY },
  phoneCard: { gap: 12, padding: 16 },
  record: { gap: 5, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  recordHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  recordName: { flex: 1, fontSize: 16, fontWeight: '700', color: NAVY },
  recordMeta: { fontSize: 13.5, color: BODY },
  recentRight: { alignItems: 'flex-end', gap: 6 },
  recentDetail: { fontSize: 13, color: BODY },
  recentError: { color: RED },
  quick: { gap: 12, padding: 14, backgroundColor: SOFT },
  quickHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  quickTitle: { fontSize: 17, fontWeight: '700', color: BLUE },
  quickRow: { flexDirection: 'row', gap: 10 },
  quickTile: { flex: 1, minWidth: 0, alignItems: 'center', gap: 8, paddingVertical: 16, paddingHorizontal: 4, borderRadius: Radii.tile, backgroundColor: WHITE, borderWidth: 1, borderColor: LINE },
  quickText: { fontSize: 13.5, color: BLUE },
});
