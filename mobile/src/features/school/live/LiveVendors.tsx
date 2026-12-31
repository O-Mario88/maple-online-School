/**
 * School admin › Accounting › Vendors on the live Go API (`api/internal/schoolbooks/suppliers.go`).
 *
 * Manages the school's supplier directory, payables aging buckets (Current, 1-30, 31-60, 61-90, 90+ days),
 * vendor creation & status toggling, and per-supplier account statements.
 */
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, EmptyState, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import { BooksDesk, type BooksFrameData, BooksHead } from '@/features/school/accounting/BooksFrame';
import { AdminPhone, PageHead } from '@/features/school/kit/AdminKit';
import { BLUE, BODY, GREEN, LINE, MUTED, NAVY, RED, SOFT, WHITE } from '@/features/portal/tokens';
import { useMe } from '@/lib/auth/auth-context';
import { financeSchools, type SchoolChoice } from '@/lib/finance/fees';
import { useUnreadCount } from '@/lib/inbox/queries';
import { adminMe } from '@/lib/school/admin-me';
import { useBooksPeriod } from '@/lib/school/books-api';
import { toast } from '@/lib/toast';
import { Maple } from '@/constants/maple';

import {
  usePayablesAging,
  useSchoolSuppliers,
  useSupplierActions,
  useSupplierStatement,
} from './school-books-extended-api';

const TITLE = 'Vendors';
const SUBTITLE = 'Manage suppliers, payment terms, payables aging, and vendor account statements.';
const CAMPUSES: readonly string[] = ['Main Campus'];
const TABS = ['Directory', 'Payables Aging'] as const;
type Tab = (typeof TABS)[number];

function ugx(n: number): string {
  return `UGX ${Math.round(n).toLocaleString('en-US')}`;
}

function SchoolVendorsView({ school, person }: { school: SchoolChoice; person: BooksFrameData['me'] }) {
  const { wide } = useShell();
  const { period } = useBooksPeriod(school.id);
  const suppliers = useSchoolSuppliers(school.id);
  const aging = usePayablesAging(school.id);
  const act = useSupplierActions(school.id);

  const [tab, setTab] = useState<Tab>('Directory');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [showForm, setShowForm] = useState(false);

  // Add vendor form
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [termsDays, setTermsDays] = useState('30');
  const [formErr, setFormErr] = useState<string | null>(null);

  const statement = useSupplierStatement(school.id, selectedId);

  const rows = useMemo(() => suppliers.data ?? [], [suppliers.data]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.contact.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q),
    );
  }, [rows, search]);

  const totals = useMemo(() => {
    const active = rows.filter((r) => r.status === 'active').length;
    const owed = rows.reduce((sum, r) => sum + r.balance_minor, 0);
    const bills = rows.reduce((sum, r) => sum + r.bills, 0);
    return { active, owed, bills };
  }, [rows]);

  const frameData: BooksFrameData = useMemo(
    () => ({
      me: person,
      books: {
        years: period.years.length ? period.years : [''],
        terms: period.anyTerm.options.length ? period.anyTerm.options : [''],
        campuses: CAMPUSES,
      },
    }),
    [person, period.years, period.anyTerm.options],
  );

  const onCreate = async () => {
    setFormErr(null);
    if (!name.trim()) {
      setFormErr('Enter the vendor name.');
      return;
    }
    const terms = Number(termsDays.replace(/[^0-9]/g, ''));
    if (!Number.isFinite(terms) || terms < 0 || terms > 365) {
      setFormErr('Payment terms must be between 0 and 365 days.');
      return;
    }
    try {
      const created = await act.create.mutateAsync({
        name: name.trim(),
        contact: contact.trim(),
        phone: phone.trim(),
        email: email.trim(),
        address: address.trim(),
        terms_days: Math.round(terms),
      });
      toast(`Vendor "${created.name}" added.`);
      setName('');
      setContact('');
      setPhone('');
      setEmail('');
      setAddress('');
      setTermsDays('30');
      setShowForm(false);
    } catch (e) {
      setFormErr(e instanceof Error ? e.message : 'Could not add vendor.');
    }
  };

  const onToggleStatus = async (id: number, current: 'active' | 'inactive') => {
    const next = current === 'active' ? 'inactive' : 'active';
    try {
      const updated = await act.update.mutateAsync({ id, patch: { status: next } });
      toast(`${updated.name} marked ${updated.status}.`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not update vendor status.');
    }
  };

  const content = suppliers.isLoading ? (
    <Loading label="Loading vendors" />
  ) : suppliers.isError ? (
    <View style={styles.state}>
      <ErrorText message={suppliers.error instanceof Error ? suppliers.error.message : 'Could not load vendors.'} />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void suppliers.refetch()} />
    </View>
  ) : (
    <View style={styles.stack}>
      {/* KPI strip */}
      <View style={styles.kpiRow}>
        <View style={[styles.kpiCard, { borderLeftColor: BLUE }]}>
          <Text style={styles.kpiLabel}>Active Vendors</Text>
          <Text style={styles.kpiValue}>{totals.active}</Text>
          <Text style={styles.kpiSub}>{rows.length} total registered</Text>
        </View>
        <View style={[styles.kpiCard, { borderLeftColor: totals.owed > 0 ? Maple.warning : GREEN }]}>
          <Text style={styles.kpiLabel}>Total Accounts Payable</Text>
          <Text style={styles.kpiValue}>{ugx(totals.owed)}</Text>
          <Text style={styles.kpiSub}>{totals.bills} recorded bills</Text>
        </View>
        <View style={[styles.kpiCard, { borderLeftColor: RED }]}>
          <Text style={styles.kpiLabel}>Overdue 30+ Days</Text>
          <Text style={styles.kpiValue}>
            {ugx(
              (aging.data?.totals.days_31_60 ?? 0) +
                (aging.data?.totals.days_61_90 ?? 0) +
                (aging.data?.totals.over_90 ?? 0),
            )}
          </Text>
          <Text style={styles.kpiSub}>As of {aging.data?.as_of ?? 'today'}</Text>
        </View>
      </View>

      {/* Add Vendor form */}
      {showForm ? (
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={styles.cardTitle}>Add Vendor / Supplier</Text>
            <Button label="Close" variant="secondary" onPress={() => setShowForm(false)} />
          </View>
          <View style={styles.formGrid}>
            <View style={styles.field}>
              <Text style={styles.label}>Vendor Name</Text>
              <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="e.g. Pearl Bookshop Uganda" placeholderTextColor={MUTED} />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Contact Person</Text>
              <TextInput style={styles.input} value={contact} onChangeText={setContact} placeholder="e.g. Sarah Namukasa" placeholderTextColor={MUTED} />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Phone</Text>
              <TextInput style={styles.input} value={phone} onChangeText={setPhone} placeholder="+256 772 000 000" placeholderTextColor={MUTED} />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Email (optional)</Text>
              <TextInput style={styles.input} value={email} onChangeText={setEmail} placeholder="accounts@vendor.ug" placeholderTextColor={MUTED} autoCapitalize="none" />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Payment Terms (days)</Text>
              <TextInput style={styles.input} value={termsDays} onChangeText={setTermsDays} placeholder="30" placeholderTextColor={MUTED} keyboardType="numeric" />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Address</Text>
              <TextInput style={styles.input} value={address} onChangeText={setAddress} placeholder="Kampala, Uganda" placeholderTextColor={MUTED} />
            </View>
          </View>
          {formErr ? <ErrorText message={formErr} /> : null}
          <View style={styles.formActions}>
            <Button
              label={act.create.isPending ? 'Saving...' : 'Save Vendor'}
              icon="check"
              onPress={() => void onCreate()}
              disabled={act.create.isPending}
            />
          </View>
        </View>
      ) : null}

      {/* Tabs & Search */}
      <View style={styles.toolbar}>
        <View style={styles.tabRow} accessibilityRole="tablist">
          {TABS.map((t) => {
            const on = tab === t;
            return (
              <Pressable
                key={t}
                style={[styles.tabPill, on && styles.tabPillOn]}
                onPress={() => setTab(t)}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}>
                <Text style={[styles.tabText, on && styles.tabTextOn]}>{t}</Text>
              </Pressable>
            );
          })}
        </View>
        {tab === 'Directory' ? (
          <View style={styles.searchBox}>
            <Icon name="search" size={16} color={MUTED} />
            <TextInput
              style={styles.searchInput}
              value={search}
              onChangeText={setSearch}
              placeholder="Search vendors by name, contact, or email..."
              placeholderTextColor={MUTED}
            />
          </View>
        ) : null}
      </View>

      {tab === 'Directory' ? (
        <View style={styles.split}>
          <View style={[styles.card, { flex: 1.5, minWidth: 300 }]}>
            <View style={styles.cardHead}>
              <Text style={styles.cardTitle}>Suppliers ({filtered.length})</Text>
              {!showForm ? <Button label="Add Vendor" icon="plus" onPress={() => setShowForm(true)} /> : null}
            </View>
            {filtered.length === 0 ? (
              <EmptyState
                icon="building"
                title="No vendors found"
                body="Add your school's bookshops, utilities, catering, and maintenance suppliers to track bills and statements."
              />
            ) : (
              <View style={styles.list}>
                {filtered.map((s) => {
                  const selected = selectedId === s.id;
                  return (
                    <Pressable accessibilityRole="button" accessibilityState={{ selected }}
                      key={s.id}
                      style={[styles.vendorRow, selected && styles.vendorRowSelected]}
                      onPress={() => setSelectedId(s.id)}>
                      <View style={styles.vendorMain}>
                        <View style={styles.titleLine}>
                          <Text style={styles.vendorName}>{s.name}</Text>
                          <View
                            style={[
                              styles.badge,
                              { backgroundColor: s.status === 'active' ? Maple.successSoft : SOFT },
                            ]}>
                            <Text style={[styles.badgeText, { color: s.status === 'active' ? Maple.successText : MUTED }]}>
                              {s.status}
                            </Text>
                          </View>
                        </View>
                        <Text style={styles.meta}>
                          {s.contact || 'No contact'} · {s.phone || 'No phone'}
                          {s.email ? ` · ${s.email}` : ''}
                        </Text>
                        <Text style={styles.meta}>
                          Terms: Net {s.terms_days} days · {s.bills} bill{s.bills === 1 ? '' : 's'}
                        </Text>
                      </View>
                      <View style={styles.vendorRight}>
                        <Text style={styles.balance}>{ugx(s.balance_minor)}</Text>
                        <View style={styles.miniActions}>
                          <Button label="Statement" variant="secondary" onPress={() => setSelectedId(s.id)} />
                          <Button
                            label={s.status === 'active' ? 'Deactivate' : 'Activate'}
                            variant="secondary"
                            onPress={() => void onToggleStatus(s.id, s.status)}
                          />
                        </View>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>

          {selectedId !== null ? (
            <View style={[styles.card, { flex: 1, minWidth: 280 }]}>
              <View style={styles.cardHead}>
                <Text style={styles.cardTitle}>
                  {statement.data ? `${statement.data.supplier} — Statement` : 'Vendor Statement'}
                </Text>
                <Button label="Close" variant="secondary" onPress={() => setSelectedId(null)} />
              </View>
              {statement.isLoading ? (
                <Loading label="Loading statement" />
              ) : statement.isError ? (
                <ErrorText message={statement.error instanceof Error ? statement.error.message : 'Could not load statement.'} />
              ) : statement.data ? (
                <View style={styles.stack}>
                  <Text style={styles.meta}>
                    Net {statement.data.terms_days} days · Closing balance:{' '}
                    <Text style={styles.bold}>{ugx(statement.data.balance_minor)}</Text>
                  </Text>
                  {statement.data.lines.length === 0 ? (
                    <Text style={styles.meta}>No approved bills or payments recorded for this vendor yet.</Text>
                  ) : (
                    statement.data.lines.map((line, i) => (
                      <View key={`${line.reference}-${i}`} style={styles.stmtLine}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.bold}>
                            {line.reference} · {line.kind}
                          </Text>
                          <Text style={styles.meta}>
                            {line.date} · {line.description}
                          </Text>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          {line.charge_minor > 0 ? <Text style={styles.bold}>+{ugx(line.charge_minor)}</Text> : null}
                          {line.paid_minor > 0 ? <Text style={[styles.bold, { color: Maple.successText }]}>−{ugx(line.paid_minor)}</Text> : null}
                          <Text style={styles.meta}>Bal {ugx(line.balance_minor)}</Text>
                        </View>
                      </View>
                    ))
                  )}
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : (
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={styles.cardTitle}>Payables Aging Summary</Text>
            <Text style={styles.meta}>As of {aging.data?.as_of ?? 'today'}</Text>
          </View>
          {aging.isLoading ? (
            <Loading label="Calculating payables aging" />
          ) : aging.isError ? (
            <ErrorText message={aging.error instanceof Error ? aging.error.message : 'Could not load payables aging.'} />
          ) : !aging.data || aging.data.results.length === 0 ? (
            <EmptyState
              icon="check"
              title="No unpaid vendor bills"
              body="All approved supplier bills are settled. Outstanding balances will appear here grouped by days overdue."
            />
          ) : (
            <View style={styles.table}>
              <View style={styles.tableHead}>
                <Text style={[styles.th, { flex: 2 }]}>Vendor</Text>
                <Text style={[styles.th, styles.numCol]}>Current</Text>
                <Text style={[styles.th, styles.numCol]}>1–30d</Text>
                <Text style={[styles.th, styles.numCol]}>31–60d</Text>
                <Text style={[styles.th, styles.numCol]}>61–90d</Text>
                <Text style={[styles.th, styles.numCol]}>90+d</Text>
                <Text style={[styles.th, styles.numCol]}>Total</Text>
              </View>
              {aging.data.results.map((r) => (
                <View key={r.supplier_id} style={styles.tr}>
                  <Text style={[styles.bold, { flex: 2 }]}>{r.supplier}</Text>
                  <Text style={[styles.numCell, styles.numCol]}>{ugx(r.current)}</Text>
                  <Text style={[styles.numCell, styles.numCol]}>{ugx(r.days_1_30)}</Text>
                  <Text style={[styles.numCell, styles.numCol]}>{ugx(r.days_31_60)}</Text>
                  <Text style={[styles.numCell, styles.numCol]}>{ugx(r.days_61_90)}</Text>
                  <Text style={[styles.numCell, styles.numCol, r.over_90 > 0 && { color: RED }]}>{ugx(r.over_90)}</Text>
                  <Text style={[styles.bold, styles.numCol, { textAlign: 'right' }]}>{ugx(r.total_minor)}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      )}
    </View>
  );

  return wide ? (
    <BooksDesk a={frameData} sub={TITLE} search="Search vendors, expenses, or accounts...">
      <BooksHead
        a={frameData}
        title={TITLE}
        subtitle={SUBTITLE}
        period={period}
        actions={
          <View style={styles.headActions}>
            <Button label="Refresh" icon="sync" variant="secondary" onPress={() => void suppliers.refetch()} />
            <Button label={showForm ? 'Hide Form' : 'Add Vendor'} icon="plus" onPress={() => setShowForm((v) => !v)} />
          </View>
        }
      />
      {content}
    </BooksDesk>
  ) : (
    <AdminPhone me={person}>
      <PageHead
        title={TITLE}
        subtitle="Suppliers, payment terms, and payables aging."
        phone
        right={<Button label="Add" icon="plus" onPress={() => setShowForm((v) => !v)} />}
      />
      {content}
    </AdminPhone>
  );
}

export function LiveVendors() {
  const me = useMe();
  const unread = useUnreadCount();
  const school = me.data ? financeSchools(me.data.memberships)[0] : undefined;
  if (me.data && !school) {
    return (
      <Screen title={TITLE}>
        <EmptyState
          icon="building"
          title="For the school's finance team"
          body="The school's director, headteacher, bursar and finance officers manage suppliers here."
        />
      </Screen>
    );
  }
  if (!school || !me.data) return <Loading label="Loading your school" />;
  const person = { ...adminMe(me.data, school.id, unread.data ?? 0), avatar: undefined };
  return <SchoolVendorsView key={school.id} school={school} person={person} />;
}

const styles = StyleSheet.create({
  state: { alignItems: 'flex-start', gap: 12, paddingVertical: 20 },
  stack: { gap: 16 },
  headActions: { flexDirection: 'row', gap: 10 },
  kpiRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  kpiCard: {
    flex: 1,
    minWidth: 210,
    backgroundColor: WHITE,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LINE,
    borderLeftWidth: 4,
    padding: 16,
    gap: 4,
  },
  kpiLabel: { fontSize: 12, fontWeight: '700', color: MUTED, textTransform: 'uppercase' },
  kpiValue: { fontSize: 22, fontWeight: '800', color: NAVY, fontVariant: ['tabular-nums'] },
  kpiSub: { fontSize: 12, color: BODY },
  card: {
    backgroundColor: WHITE,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LINE,
    padding: 16,
    gap: 14,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 },
  cardTitle: { fontSize: 16, fontWeight: '800', color: NAVY },
  formGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  field: { flex: 1, minWidth: 220, gap: 6 },
  label: { fontSize: 12, fontWeight: '700', color: NAVY },
  input: {
    borderWidth: 1,
    borderColor: LINE,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: NAVY,
    backgroundColor: WHITE,
  },
  formActions: { flexDirection: 'row', justifyContent: 'flex-end' },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  tabRow: { flexDirection: 'row', gap: 8 },
  tabPill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: WHITE, borderWidth: 1, borderColor: LINE },
  tabPillOn: { backgroundColor: NAVY, borderColor: NAVY },
  tabText: { fontSize: 13, fontWeight: '700', color: BODY },
  tabTextOn: { color: WHITE },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: LINE,
    borderRadius: 10,
    paddingHorizontal: 12,
    minWidth: 240,
    flex: 1,
    maxWidth: 360,
  },
  searchInput: { flex: 1, paddingVertical: 9, fontSize: 13, color: NAVY },
  split: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' },
  list: { gap: 10 },
  vendorRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 12,
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: WHITE,
  },
  vendorRowSelected: { borderColor: BLUE, backgroundColor: Maple.subtle },
  vendorMain: { flex: 1, minWidth: 220, gap: 4 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  vendorName: { fontSize: 15, fontWeight: '700', color: NAVY },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  badgeText: { fontSize: 11, fontWeight: '700', textTransform: 'capitalize' },
  meta: { fontSize: 12, color: MUTED },
  bold: { fontSize: 13, fontWeight: '700', color: NAVY },
  vendorRight: { alignItems: 'flex-end', gap: 8 },
  balance: { fontSize: 16, fontWeight: '800', color: NAVY, fontVariant: ['tabular-nums'] },
  miniActions: { flexDirection: 'row', gap: 8 },
  stmtLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: LINE,
  },
  table: { borderWidth: 1, borderColor: LINE, borderRadius: 10, overflow: 'hidden' },
  tableHead: { flexDirection: 'row', backgroundColor: SOFT, padding: 10, borderBottomWidth: 1, borderBottomColor: LINE, gap: 8 },
  th: { fontSize: 11, fontWeight: '700', color: MUTED, textTransform: 'uppercase' },
  tr: { flexDirection: 'row', padding: 12, borderBottomWidth: 1, borderBottomColor: LINE, gap: 8, alignItems: 'center' },
  numCol: { flex: 1, textAlign: 'right' },
  numCell: { fontSize: 12, color: BODY, fontVariant: ['tabular-nums'] },
});
