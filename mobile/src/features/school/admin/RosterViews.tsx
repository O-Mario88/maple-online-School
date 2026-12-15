import { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Btn, Card, CardHead, IconTile, Pill, UnderTabs } from '@/features/portal/PortalParts';
import { BLUE, BODY, GREEN, LINE, MUTED, NAVY, RED, SOFT, type Tone, WHITE } from '@/features/portal/tokens';
import { saveCsv } from '@/lib/files/save-csv';
import { Maple } from '@/constants/maple';
import { Overlay, Palette } from '@/constants/palette';

import { AdminDesk, AdminPhone, Cell, type Column, DataTable, ListCard, ListRow, MiniBtn, PageHead, Search, Segments, StatusCell, Steps, useSelection } from '../kit/AdminKit';
import { Donut, DonutLabel } from '../kit/Charts';
import { buildErrorRowsCsv, buildTemplateCsv, type RosterRow, type RosterStatus, type SchoolRosterLive, type SchoolRosterPageData, type SchoolRosterSectionData } from './rosters-data';

type Admin = SchoolRosterPageData;
type Roster = SchoolRosterSectionData;

const AUDIENCES = ['Students', 'Teachers', 'Parents'] as const;
const STATUS_TONE: Readonly<Record<RosterStatus, Tone>> = { Ready: 'green', 'Missing email': 'red', Duplicate: 'orange' };
const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

/** The import's working state: edited rows, the review tab and what's ticked. */
function useImport(r: Roster, live?: SchoolRosterLive) {
  const [localRows, setLocalRows] = useState<readonly RosterRow[]>(r.rows);
  const [tab, setTab] = useState('All');
  const [selected, toggle, clear] = useSelection();

  const rows = live ? r.rows : localRows;

  const fixEmail = (row: RosterRow, email: string) => {
    if (live && row.id) {
      live.onFixRow(row.id, { email });
      return;
    }
    setLocalRows((prev) => prev.map((x) => (x.n === row.n ? { ...x, email, status: x.status === 'Missing email' && isEmail(email) ? 'Ready' : x.status } : x)));
  };

  const fixStatus = (row: RosterRow, status: RosterStatus) => {
    if (live && row.id) {
      live.onFixRow(row.id, { status });
      return;
    }
    setLocalRows((prev) => prev.map((x) => (x.n === row.n ? { ...x, status } : x)));
  };

  const addLocal = (input: { first: string; last: string; cls: string; dob: string; gender: string; phone: string; email: string }) => {
    const n = localRows.length + 1;
    const status: RosterStatus = isEmail(input.email) ? 'Ready' : 'Missing email';
    setLocalRows((prev) => [...prev, { id: Date.now(), n, ...input, status }]);
  };

  const remove = (keys: ReadonlySet<string>) => {
    if (live) {
      const ids = rows.filter((x) => keys.has(String(x.id ?? x.n)) && x.id).map((x) => x.id!);
      if (ids.length > 0) live.onRemoveRows(ids);
      return;
    }
    setLocalRows((prev) => prev.filter((x) => !keys.has(String(x.id ?? x.n))));
  };

  const fixed = live ? 0 : r.rows.filter((x) => x.status === 'Missing email').length - localRows.filter((x) => x.status === 'Missing email').length;
  const counts = { ready: r.summary.ready + fixed, review: Math.max(0, r.summary.review - fixed), duplicates: r.summary.duplicates };
  const shown = rows.filter((x) => (tab === 'All' ? true : tab === 'Ready' ? x.status === 'Ready' : tab === 'Needs Review' ? x.status === 'Missing email' : x.status === 'Duplicate'));
  return { rows, shown, tab, setTab, selected, toggle, clear, fixEmail, fixStatus, addLocal, remove, counts };
}

/** The drop zone: drag a spreadsheet here or choose a file, with the three templates under it. */
function DropZone({
  r,
  onChoose,
  onDownloadTemplate,
  phone = false,
}: {
  r: Roster;
  onChoose: () => void;
  onDownloadTemplate: (label: string) => void;
  phone?: boolean;
}) {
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
            <Pressable key={t} style={styles.template} onPress={() => onDownloadTemplate(t)} accessibilityRole="button" accessibilityLabel={`Download ${t}`}>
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

/** Map Columns: each spreadsheet column beside the Maple field it fills. */
function Mapping({ r, map, onCycle }: { r: Roster; map: readonly string[]; onCycle: (idx: number) => void }) {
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
          const value = map[i] ?? m[1];
          const skip = value === 'Skip this column';
          return (
            <View key={m[0]} style={styles.mapRow}>
              <Text style={[styles.mapCol, styles.flex]}>{m[0]}</Text>
              <Pressable
                style={[styles.mapSelect, styles.mapField]}
                onPress={() => onCycle(i)}
                accessibilityRole="button"
                accessibilityLabel={`${m[0]} maps to ${value}. Tap to change`}>
                <Text style={styles.mapValue} numberOfLines={1}>
                  {value}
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
function EmailField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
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
      accessibilityLabel="Parent email"
    />
  );
}

/** Roster Manager on the desktop reference. */
export function RosterDesk({ a, live }: { a: Admin; live?: SchoolRosterLive }) {
  const r = a.roster;
  const imp = useImport(r, live);
  const [audience, setAudience] = useState<string>('Students');
  const [query, setQuery] = useState('');
  const [classFilter, setClassFilter] = useState<string>('All');
  const [map, setMap] = useState<readonly string[]>(() => r.mapping.map((m) => m[1]));
  const [historyOpen, setHistoryOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [csvDraft, setCsvDraft] = useState('');
  const [menuRow, setMenuRow] = useState<RosterRow | null>(null);
  const [dispatchNotice, setDispatchNotice] = useState<string | null>(null);

  // Add individual form state
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [cls, setCls] = useState('P4A');
  const [phone, setPhone] = useState('+256 772 ');
  const [email, setEmail] = useState('');

  const classOptions = useMemo(() => ['All', ...Array.from(new Set(imp.rows.map((x) => x.cls).filter(Boolean)))], [imp.rows]);
  const cycleClassFilter = () => {
    const idx = classOptions.indexOf(classFilter);
    setClassFilter(classOptions[(idx + 1) % classOptions.length]);
  };

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return imp.shown.filter((x) => {
      if (classFilter !== 'All' && x.cls !== classFilter) return false;
      if (!q) return true;
      return `${x.first} ${x.last} ${x.status} ${x.email} ${x.cls}`.toLowerCase().includes(q);
    });
  }, [imp.shown, query, classFilter]);

  const downloadTemplate = (label: string) => {
    const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    void saveCsv(`${slug}.csv`, buildTemplateCsv(label));
  };

  const exportErrors = () => {
    void saveCsv('roster-errors.csv', buildErrorRowsCsv(imp.rows));
  };

  const submitAdd = () => {
    if (!first.trim() || !last.trim()) return;
    const payload = { audience, first: first.trim(), last: last.trim(), cls: cls.trim() || 'P4A', dob: '2015-01-01', gender: 'Female', phone: phone.trim(), email: email.trim() };
    if (live) live.onAddRow(payload);
    else imp.addLocal(payload);
    setFirst('');
    setLast('');
    setEmail('');
    setAddOpen(false);
  };

  const submitCsvUpload = () => {
    const lines = csvDraft
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    for (const line of lines) {
      const cols = line.split(',').map((c) => c.trim());
      if (cols.length < 2 || cols[0].toLowerCase() === 'first name') continue;
      const payload = {
        audience,
        first: cols[0],
        last: cols[1],
        cls: cols[2] || 'P4A',
        dob: cols[3] || '2015-01-01',
        gender: cols[4] || 'Female',
        phone: cols[5] || '',
        email: cols[6] || '',
      };
      if (live) live.onAddRow(payload);
      else imp.addLocal(payload);
    }
    setCsvDraft('');
    setUploadOpen(false);
  };

  const runImport = () => {
    const selectedIds = imp.rows.filter((x) => imp.selected.has(String(x.id ?? x.n)) && x.id).map((x) => x.id!);
    if (selectedIds.length === 0 && imp.selected.size === 0) return;
    if (live) {
      live.onImportRows(audience, selectedIds);
    } else {
      imp.remove(imp.selected);
    }
    imp.clear();
  };

  const runDispatch = (channel: 'qr' | 'sms') => {
    const count = imp.selected.size || imp.counts.ready;
    if (live) {
      live.onDispatchCodes(channel, count);
    } else {
      setDispatchNotice(channel === 'qr' ? `Prepared Parent Claim QR cards for ${count} families.` : `Queued Parent Claim SMS codes for ${count} families.`);
    }
  };

  const columns: readonly Column<RosterRow>[] = [
    { label: '#', width: 34, render: (x) => <Cell>{x.n}</Cell> },
    { label: 'First Name', flex: 1, render: (x) => <Cell strong>{x.first}</Cell> },
    { label: 'Last Name', flex: 1, render: (x) => <Cell strong>{x.last}</Cell> },
    { label: 'Class', flex: 0.7, render: (x) => <Cell>{x.cls}</Cell> },
    { label: 'Date of Birth', flex: 1.05, render: (x) => <Cell>{x.dob}</Cell> },
    { label: 'Gender', flex: 0.8, render: (x) => <Cell>{x.gender}</Cell> },
    { label: 'Parent Phone', flex: 1.4, render: (x) => <Cell>{x.phone}</Cell> },
    { label: 'Parent Email', flex: 1.9, render: (x) => <EmailField key={`${x.id ?? x.n}-${x.status}`} value={x.email} onChange={(v) => imp.fixEmail(x, v)} /> },
    { label: 'Status', flex: 1.3, render: (x) => <StatusCell label={x.status} tone={STATUS_TONE[x.status]} icon={x.status === 'Ready' ? 'check' : 'alert'} /> },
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
        <MiniBtn label="Download Templates" icon="download" onPress={() => downloadTemplate(`${audience} Roster Template`)} />
        <MiniBtn label="View Import History" icon="doc" onPress={() => setHistoryOpen(true)} />
        <Btn label="Add Individual" icon="plus" onPress={() => setAddOpen(true)} height={44} />
      </View>
      <Steps steps={r.steps} current={0} />
      <Card style={styles.importCard}>
        <View style={styles.dropCol}>
          <DropZone r={r} onChoose={() => setUploadOpen(true)} onDownloadTemplate={downloadTemplate} />
        </View>
        <View style={styles.mapWrap}>
          <View style={styles.fileRow}>
            <IconTile icon="doc" tone="green" solid size={40} radius={9} />
            <View style={styles.flex}>
              <Text style={styles.fileName}>{r.file.name}</Text>
              <Text style={styles.fileMeta}>{`${r.file.size}  •  ${r.file.rows} rows`}</Text>
            </View>
            <MiniBtn label="Change File" onPress={() => setUploadOpen(true)} />
          </View>
          <View style={styles.panes}>
            <View style={styles.mapPane}>
              <Mapping
                r={r}
                map={map}
                onCycle={(i) => setMap((prev) => prev.map((v, k) => (k === i ? r.fields[(r.fields.indexOf(v) + 1) % r.fields.length] : v)))}
              />
            </View>
            <View style={styles.sumPane}>
              <View style={styles.sumHead}>
                <Text style={styles.paneTitle}>Import Summary</Text>
                <Pressable onPress={() => setMap(r.mapping.map((m) => m[1]))} accessibilityRole="button" accessibilityLabel="Reset Mapping">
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
              <MiniBtn label={classFilter === 'All' ? 'Filters' : `Class: ${classFilter}`} icon="filter" onPress={cycleClassFilter} />
              <MiniBtn label="Export Errors" icon="download" onPress={exportErrors} />
            </View>
          }
        />
        <UnderTabs items={tabs} active={tabs.find((t) => tabKey(t) === imp.tab) ?? tabs[0]} onChange={(t) => imp.setTab(tabKey(t))} size={14} />
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(x) => String(x.id ?? x.n)}
          check
          menu
          selected={imp.selected}
          onToggle={imp.toggle}
          onMenu={setMenuRow}
        />
        {dispatchNotice ? <Text style={styles.dispatchNote}>{dispatchNotice}</Text> : null}
        <View style={styles.footer}>
          <Text style={styles.footerText}>{`${n} of ${r.summary.total} selected`}</Text>
          <View style={styles.flex} />
          <MiniBtn
            label="Remove Selected"
            icon="trash"
            tone="red"
            onPress={() => {
              if (!n) return;
              imp.remove(imp.selected);
              imp.clear();
            }}
          />
          <MiniBtn label="Print QR Codes" icon="qr" onPress={() => runDispatch('qr')} />
          <MiniBtn label="Send via SMS" icon="chat" onPress={() => runDispatch('sms')} />
          <Btn label="Import Selected" onPress={runImport} height={44} disabled={!n} style={n ? undefined : styles.disabled} />
        </View>
      </Card>

      <Modal visible={addOpen} transparent animationType="fade" onRequestClose={() => setAddOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{`Add Individual ${audience.slice(0, -1)}`}</Text>
            <TextInput style={styles.input} placeholder="First name" value={first} onChangeText={setFirst} accessibilityLabel="First name" />
            <TextInput style={styles.input} placeholder="Last name" value={last} onChangeText={setLast} accessibilityLabel="Last name" />
            <TextInput style={styles.input} placeholder="Class (e.g. P4A)" value={cls} onChangeText={setCls} accessibilityLabel="Class" />
            <TextInput style={styles.input} placeholder="Parent phone" value={phone} onChangeText={setPhone} accessibilityLabel="Parent phone" />
            <TextInput style={styles.input} placeholder="Parent email" value={email} onChangeText={setEmail} autoCapitalize="none" accessibilityLabel="Parent email" />
            <View style={styles.modalActions}>
              <Btn label="Cancel" kind="outline" onPress={() => setAddOpen(false)} height={44} style={styles.flex} />
              <Btn label="Add to Roster" onPress={submitAdd} height={44} style={styles.flex} disabled={!first.trim() || !last.trim()} />
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={uploadOpen} transparent animationType="fade" onRequestClose={() => setUploadOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Upload CSV Rows</Text>
            <Text style={styles.paneSub}>Paste comma-separated rows (First, Last, Class, DOB, Gender, Phone, Email) to stage into this import.</Text>
            <TextInput
              style={[styles.input, styles.csvArea]}
              multiline
              placeholder="Amina,Nambi,P4A,2015-05-10,Female,+256 772 555 111,amina@example.com"
              value={csvDraft}
              onChangeText={setCsvDraft}
              accessibilityLabel="CSV rows"
            />
            <View style={styles.modalActions}>
              <Btn label="Cancel" kind="outline" onPress={() => setUploadOpen(false)} height={44} style={styles.flex} />
              <Btn label="Stage Rows" onPress={submitCsvUpload} height={44} style={styles.flex} disabled={!csvDraft.trim()} />
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={historyOpen} transparent animationType="fade" onRequestClose={() => setHistoryOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Recent Imports</Text>
            {r.recent.map((x) => (
              <View key={x.id ?? x.name} style={styles.histRow}>
                <View style={styles.flex}>
                  <Text style={styles.fileName}>{x.name}</Text>
                  <Text style={styles.fileMeta}>{`${x.when} • ${x.detail}`}</Text>
                </View>
                <Pill label={x.status} tone={x.status.includes('errors') ? 'orange' : 'green'} size={12} />
              </View>
            ))}
            <Btn label="Close" kind="outline" onPress={() => setHistoryOpen(false)} height={44} />
          </View>
        </View>
      </Modal>

      <Modal visible={menuRow !== null} transparent animationType="fade" onRequestClose={() => setMenuRow(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{menuRow ? `${menuRow.first} ${menuRow.last}` : ''}</Text>
            <Text style={styles.paneSub}>{menuRow ? `${menuRow.cls} • ${menuRow.status} • ${menuRow.email || 'No email'}` : ''}</Text>
            {menuRow ? (
              <View style={styles.modalStack}>
                {menuRow.status !== 'Ready' ? (
                  <Btn
                    label="Mark as Ready"
                    kind="soft"
                    onPress={() => {
                      imp.fixStatus(menuRow, 'Ready');
                      setMenuRow(null);
                    }}
                    height={44}
                  />
                ) : null}
                <Pressable
                  style={styles.dangerBtn}
                  onPress={() => {
                    imp.remove(new Set([String(menuRow.id ?? menuRow.n)]));
                    setMenuRow(null);
                  }}
                  accessibilityRole="button">
                  <Text style={styles.dangerBtnText}>Remove from Staging</Text>
                </Pressable>
                <Btn label="Close" kind="outline" onPress={() => setMenuRow(null)} height={44} />
              </View>
            ) : null}
          </View>
        </View>
      </Modal>
    </AdminDesk>
  );
}

/** A record as a phone card: name, class, contact and its status; a missing email can be typed in place. */
function RecordCard({ x, onFix }: { x: RosterRow; onFix: (email: string) => void }) {
  return (
    <View style={styles.record}>
      <View style={styles.recordHead}>
        <Text style={styles.recordName}>{`${x.first} ${x.last}`}</Text>
        <StatusCell label={x.status} tone={STATUS_TONE[x.status]} icon={x.status === 'Ready' ? 'check' : 'alert'} />
      </View>
      <Text style={styles.recordMeta}>{`${x.cls}  •  ${x.gender}  •  ${x.dob}`}</Text>
      <Text style={styles.recordMeta}>{x.phone}</Text>
      <EmailField key={x.status} value={x.email} onChange={onFix} />
    </View>
  );
}

/** The phone reference: audience tabs, the drop zone, templates, recent imports and quick actions. */
export function RosterPhone({ a, live }: { a: Admin; live?: SchoolRosterLive }) {
  const r = a.roster;
  const imp = useImport(r, live);
  const [audience, setAudience] = useState<string>('Students');
  const [loaded, setLoaded] = useState(false);
  const [showAllRecent, setShowAllRecent] = useState(false);
  const [phoneNotice, setPhoneNotice] = useState<string | null>(null);
  const recentTone = (s: string): Tone => (s.includes('errors') ? 'orange' : 'green');

  const downloadTemplate = (label: string) => {
    const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    void saveCsv(`${slug}.csv`, buildTemplateCsv(label));
  };

  const importReady = () => {
    if (live) {
      live.onImportRows(audience, []);
    } else {
      setPhoneNotice(`Imported ${imp.counts.ready} ${audience.toLowerCase()}. Parent claim codes ready.`);
    }
  };

  const dispatch = (channel: 'qr' | 'sms') => {
    if (live) {
      live.onDispatchCodes(channel, r.summary.ready);
    } else {
      setPhoneNotice(channel === 'qr' ? `Prepared QR codes for ${r.summary.ready} families.` : `Sent SMS codes to ${r.summary.ready} families.`);
    }
  };

  return (
    <AdminPhone me={a.me}>
      <PageHead title="Roster Manager" subtitle="Import and manage students, teachers and parents." phone />
      <Segments items={AUDIENCES} active={audience} onChange={setAudience} stretch />
      {phoneNotice ? <Text style={styles.dispatchNote}>{phoneNotice}</Text> : null}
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
            <RecordCard key={x.id ?? x.n} x={x} onFix={(v) => imp.fixEmail(x, v)} />
          ))}
          <Btn label={`Import ${imp.counts.ready} Ready Records`} onPress={importReady} height={54} />
        </>
      ) : (
        <>
          <DropZone r={r} onChoose={() => setLoaded(true)} onDownloadTemplate={downloadTemplate} phone />
          <Card style={styles.phoneCard}>
            <Text style={styles.paneTitleLarge}>Or download template</Text>
            <Pressable style={styles.templatePhone} onPress={() => downloadTemplate(`${audience.slice(0, -1)} Roster Template`)} accessibilityRole="button" accessibilityLabel="Download the roster template">
              <Icon name="download" size={22} color={BLUE} />
              <Text style={styles.templateTextLarge}>{`${audience.slice(0, -1)} Roster Template (CSV)`}</Text>
            </Pressable>
          </Card>
        </>
      )}
      <ListCard title="Recent Imports" onAll={() => setShowAllRecent((v) => !v)}>
        {(showAllRecent ? r.recent : r.recent.slice(0, 3)).map((x, i, arr) => (
          <ListRow
            key={x.id ?? x.name}
            last={i === arr.length - 1}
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
            { label: 'Import Roster', icon: 'upload' as const, run: () => setLoaded(true) },
            { label: 'Print QR Codes', icon: 'qr' as const, run: () => dispatch('qr') },
            { label: 'Send via SMS', icon: 'chat' as const, run: () => dispatch('sms') },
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
  dispatchNote: { fontSize: 13.5, fontWeight: '600', color: GREEN, paddingHorizontal: 4 },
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
  quickTile: { flex: 1, minWidth: 0, alignItems: 'center', gap: 8, paddingVertical: 16, paddingHorizontal: 4, borderRadius: 12, backgroundColor: WHITE, borderWidth: 1, borderColor: LINE },
  quickText: { fontSize: 13.5, color: BLUE },
  modalBackdrop: { flex: 1, backgroundColor: Overlay.blackA45, alignItems: 'center', justifyContent: 'center', padding: 20 },
  modalCard: { width: '100%', maxWidth: 460, borderRadius: 16, backgroundColor: WHITE, padding: 20, gap: 12, borderWidth: 1, borderColor: LINE },
  modalTitle: { fontSize: 18, fontWeight: '800', color: NAVY },
  input: { height: 44, borderRadius: 10, borderWidth: 1, borderColor: LINE, paddingHorizontal: 14, fontSize: 14.5, color: NAVY, backgroundColor: SOFT },
  csvArea: { height: 110, paddingVertical: 10, textAlignVertical: 'top' },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  modalStack: { gap: 10 },
  histRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderColor: LINE },
  dangerBtn: { height: 44, borderRadius: 10, borderWidth: 1, borderColor: RED, alignItems: 'center', justifyContent: 'center', backgroundColor: WHITE },
  dangerBtnText: { fontSize: 14.5, fontWeight: '700', color: RED },
});
