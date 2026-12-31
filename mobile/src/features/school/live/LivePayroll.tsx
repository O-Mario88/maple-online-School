/**
 * School admin › Accounting › Payroll on the live Go API (`api/internal/schoolbooks/payroll*.go`).
 *
 * Supports the full Ugandan school payroll workflow:
 * 1. School Tax Profile (URA TIN, NSSF Employer Code, legal form, verification by Director/Head Teacher)
 * 2. Staff Register (add / deactivate employees, national ID, TIN, NSSF, residency, base salary, payout rail)
 * 3. Monthly Payroll Runs (prepare draft, inspect PAYE/NSSF/LST breakdown, approve & post journal,
 *    record URA PRN + NSSF receipt remittance, and download disbursement CSV, PAYE return, NSSF schedule & payslips PDF)
 */
import { useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, EmptyState, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import { BooksDesk, type BooksFrameData, BooksHead } from '@/features/school/accounting/BooksFrame';
import { AdminPhone, PageHead } from '@/features/school/kit/AdminKit';
import { BLUE, BODY, GREEN, LINE, MUTED, NAVY, SOFT, WHITE } from '@/features/portal/tokens';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { financeSchools, type SchoolChoice } from '@/lib/finance/fees';
import { useUnreadCount } from '@/lib/inbox/queries';
import { adminMe } from '@/lib/school/admin-me';
import { useBooksPeriod } from '@/lib/school/books-api';
import { toast } from '@/lib/toast';
import { Categorical, Maple } from '@/constants/maple';

import {
  type SchoolTaxProfile,
  usePayrollActions,
  usePayrollEmployees,
  usePayrollRunDetail,
  usePayrollRuns,
  useSchoolTaxProfile,
} from './school-books-extended-api';

const TITLE = 'Payroll';
const SUBTITLE = 'Staff register, monthly PAYE & NSSF payroll runs, statutory remittances, and payslips.';
const CAMPUSES: readonly string[] = ['Main Campus'];
const TABS = ['Payroll Runs', 'Staff Register', 'Tax Profile'] as const;
type Tab = (typeof TABS)[number];

const LEGAL_FORMS: readonly { key: SchoolTaxProfile['legal_form']; label: string }[] = [
  { key: 'COMPANY', label: 'Company' },
  { key: 'SOLE_PROPRIETOR', label: 'Sole Proprietor' },
  { key: 'EXEMPT_ORGANISATION', label: 'Exempt Organisation' },
];

function ugx(n: number): string {
  return `UGX ${Math.round(n).toLocaleString('en-US')}`;
}

function currentMonthIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function SchoolPayrollView({ school, person }: { school: SchoolChoice; person: BooksFrameData['me'] }) {
  const { wide } = useShell();
  const { period } = useBooksPeriod(school.id);
  const taxProfile = useSchoolTaxProfile(school.id);
  const employees = usePayrollEmployees(school.id);
  const runs = usePayrollRuns(school.id);
  const act = usePayrollActions(school.id);

  const [tab, setTab] = useState<Tab>('Payroll Runs');
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);
  const runDetail = usePayrollRunDetail(school.id, selectedRunId);

  // Prepare run form
  const [runMonth, setRunMonth] = useState(currentMonthIso);
  const [runErr, setRunErr] = useState<string | null>(null);

  // Remittance form
  const [uraPrn, setUraPrn] = useState('');
  const [nssfReceipt, setNssfReceipt] = useState('');
  const [remitErr, setRemitErr] = useState<string | null>(null);

  // Add employee form
  const [showAddEmp, setShowAddEmp] = useState(false);
  const [empName, setEmpName] = useState('');
  const [empNationalId, setEmpNationalId] = useState('');
  const [empTin, setEmpTin] = useState('');
  const [empNssf, setEmpNssf] = useState('');
  const [empResidency, setEmpResidency] = useState<'RESIDENT' | 'NON_RESIDENT'>('RESIDENT');
  const [empSalary, setEmpSalary] = useState('');
  const [empChannel, setEmpChannel] = useState<'BANK' | 'MOBILE_MONEY'>('BANK');
  const [empAccount, setEmpAccount] = useState('');
  const [empErr, setEmpErr] = useState<string | null>(null);

  // Tax profile form overrides (falls back cleanly to live taxProfile.data without render-time setState)
  const [legalFormOverride, setLegalForm] = useState<SchoolTaxProfile['legal_form'] | null>(null);
  const [schoolTinOverride, setSchoolTin] = useState<string | null>(null);
  const [nssfCodeOverride, setNssfCode] = useState<string | null>(null);
  const [vatOverride, setVatRegistered] = useState<boolean | null>(null);
  const [lstMonthOverride, setLstMonth] = useState<string | null>(null);
  const [exemptionRefOverride, setExemptionRef] = useState<string | null>(null);
  const [exemptionExpiryOverride, setExemptionExpiry] = useState<string | null>(null);
  const [taxErr, setTaxErr] = useState<string | null>(null);

  const legalForm = legalFormOverride ?? taxProfile.data?.legal_form ?? 'COMPANY';
  const schoolTin = schoolTinOverride ?? taxProfile.data?.tin ?? '';
  const nssfCode = nssfCodeOverride ?? taxProfile.data?.nssf_employer_code ?? '';
  const vatRegistered = vatOverride ?? taxProfile.data?.vat_registered ?? false;
  const lstMonth = lstMonthOverride ?? String(taxProfile.data?.lst_month ?? 0);
  const exemptionRef = exemptionRefOverride ?? taxProfile.data?.exemption_ruling_ref ?? '';
  const exemptionExpiry = exemptionExpiryOverride ?? taxProfile.data?.exemption_expires_on ?? '';

  const empRows = useMemo(() => employees.data ?? [], [employees.data]);
  const runRows = useMemo(() => runs.data ?? [], [runs.data]);
  const activeStaffCount = useMemo(() => empRows.filter((e) => e.active).length, [empRows]);
  const monthlyGrossBase = useMemo(
    () => empRows.filter((e) => e.active).reduce((sum, e) => sum + e.base_salary_ugx, 0),
    [empRows],
  );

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

  const onPrepareRun = async () => {
    setRunErr(null);
    if (!/^\d{4}-\d{2}$/.test(runMonth.trim())) {
      setRunErr('Enter the payroll month as YYYY-MM (for example, 2026-12).');
      return;
    }
    try {
      const created = await act.prepareRun.mutateAsync(runMonth.trim());
      toast(`Draft payroll run prepared for ${created.month} (${created.lines.length} staff).`);
      setSelectedRunId(created.id);
    } catch (e) {
      setRunErr(e instanceof Error ? e.message : 'Could not prepare payroll run.');
    }
  };

  const onApproveRun = async (id: number) => {
    try {
      const updated = await act.approveRun.mutateAsync(id);
      toast(`Payroll ${updated.month} approved and posted to the ledger.`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not approve payroll run.');
    }
  };

  const onRemitRun = async (id: number) => {
    setRemitErr(null);
    if (uraPrn.trim().length < 6 || nssfReceipt.trim().length < 3) {
      setRemitErr('Enter both the URA Payment Registration Number (min 6 chars) and NSSF receipt number.');
      return;
    }
    try {
      const updated = await act.remitRun.mutateAsync({
        runId: id,
        ura_prn: uraPrn.trim(),
        nssf_receipt: nssfReceipt.trim(),
      });
      toast(`Statutory remittance recorded for ${updated.month}.`);
      setUraPrn('');
      setNssfReceipt('');
    } catch (e) {
      setRemitErr(e instanceof Error ? e.message : 'Could not record statutory remittance.');
    }
  };

  const onDownload = async (
    runId: number,
    month: string,
    file: 'disbursement.csv' | 'paye-return.csv' | 'nssf-schedule.csv' | 'payslips.pdf',
  ) => {
    try {
      const out = await act.downloadExport(runId, file);
      if (out.text !== undefined) {
        await saveCsv(`${month}-${file}`, out.text);
        toast(`Downloaded ${month}-${file}.`);
      } else if (out.blob && Platform.OS === 'web' && typeof document !== 'undefined') {
        const url = URL.createObjectURL(out.blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${month}-${file}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        toast(`Downloaded ${month}-${file}.`);
      } else {
        toast('PDF payslips download is available on Maple web.');
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : `Could not download ${file}.`);
    }
  };

  const onAddEmployee = async () => {
    setEmpErr(null);
    const salary = Number(empSalary.replace(/[^0-9]/g, ''));
    if (!empName.trim() || !empNationalId.trim() || !empAccount.trim()) {
      setEmpErr('Fill in full name, national ID, and payout account number.');
      return;
    }
    if (!Number.isFinite(salary) || salary < 0) {
      setEmpErr('Enter a valid monthly base salary in UGX.');
      return;
    }
    try {
      const created = await act.addEmployee.mutateAsync({
        full_name: empName.trim(),
        national_id: empNationalId.trim().toUpperCase(),
        tin: empTin.trim(),
        nssf_number: empNssf.trim(),
        residency: empResidency,
        base_salary_ugx: Math.round(salary),
        payout_channel: empChannel,
        payout_account: empAccount.trim(),
      });
      toast(`${created.full_name} added to the staff register.`);
      setEmpName('');
      setEmpNationalId('');
      setEmpTin('');
      setEmpNssf('');
      setEmpSalary('');
      setEmpAccount('');
      setShowAddEmp(false);
    } catch (e) {
      setEmpErr(e instanceof Error ? e.message : 'Could not add employee.');
    }
  };

  const onSaveTaxProfile = async () => {
    setTaxErr(null);
    try {
      await act.saveTaxProfile.mutateAsync({
        legal_form: legalForm,
        tin: schoolTin.trim(),
        nssf_employer_code: nssfCode.trim(),
        vat_registered: vatRegistered,
        exemption_ruling_ref: exemptionRef.trim(),
        exemption_expires_on: exemptionExpiry.trim() || null,
        lst_month: Number(lstMonth) || 0,
      });
      toast('School tax profile saved. A Director or Head Teacher can now verify it.');
    } catch (e) {
      setTaxErr(e instanceof Error ? e.message : 'Could not save tax profile.');
    }
  };

  const onVerifyTaxProfile = async () => {
    try {
      await act.verifyTaxProfile.mutateAsync();
      toast('School tax profile verified. Payroll runs are now unlocked.');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not verify tax profile.');
    }
  };

  const loading = employees.isLoading || runs.isLoading || taxProfile.isLoading;
  const content = loading ? (
    <Loading label="Loading school payroll" />
  ) : employees.isError || runs.isError ? (
    <View style={styles.state}>
      <ErrorText
        message={
          (employees.error instanceof Error && employees.error.message) ||
          (runs.error instanceof Error && runs.error.message) ||
          'Could not load payroll data.'
        }
      />
      <Button
        label="Try again"
        icon="sync"
        variant="secondary"
        onPress={() => {
          void employees.refetch();
          void runs.refetch();
          void taxProfile.refetch();
        }}
      />
    </View>
  ) : (
    <View style={styles.stack}>
      {/* KPI strip */}
      <View style={styles.kpiRow}>
        <View style={[styles.kpiCard, { borderLeftColor: taxProfile.data?.verified ? GREEN : Maple.warning }]}>
          <Text style={styles.kpiLabel}>Tax Profile</Text>
          <Text style={styles.kpiValue}>
            {taxProfile.data?.verified ? 'Verified' : taxProfile.data ? 'Pending Verify' : 'Not Configured'}
          </Text>
          <Text style={styles.kpiSub}>
            {taxProfile.data ? `TIN ${taxProfile.data.tin} · NSSF ${taxProfile.data.nssf_employer_code}` : 'Required before payroll runs'}
          </Text>
        </View>
        <View style={[styles.kpiCard, { borderLeftColor: BLUE }]}>
          <Text style={styles.kpiLabel}>Active Staff</Text>
          <Text style={styles.kpiValue}>{activeStaffCount}</Text>
          <Text style={styles.kpiSub}>{empRows.length} total on register</Text>
        </View>
        <View style={[styles.kpiCard, { borderLeftColor: Categorical.teal }]}>
          <Text style={styles.kpiLabel}>Monthly Gross Base</Text>
          <Text style={styles.kpiValue}>{ugx(monthlyGrossBase)}</Text>
          <Text style={styles.kpiSub}>{runRows.length} payroll run{runRows.length === 1 ? '' : 's'} recorded</Text>
        </View>
      </View>

      {/* Tabs */}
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

      {/* TAB 1: Payroll Runs */}
      {tab === 'Payroll Runs' ? (
        <View style={styles.stack}>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Prepare Monthly Payroll Run</Text>
            <Text style={styles.meta}>
              Calculates Uganda PAYE bands, 5% employee NSSF, 10% employer NSSF, and Local Service Tax for every active employee.
            </Text>
            <View style={styles.inlineRow}>
              <TextInput
                style={[styles.input, { maxWidth: 180 }]}
                value={runMonth}
                onChangeText={setRunMonth}
                placeholder="YYYY-MM"
                placeholderTextColor={MUTED}
              />
              <Button
                label={act.prepareRun.isPending ? 'Preparing...' : 'Prepare Draft Run'}
                icon="plus"
                onPress={() => void onPrepareRun()}
                disabled={act.prepareRun.isPending}
              />
            </View>
            {runErr ? <ErrorText message={runErr} /> : null}
          </View>

          <View style={styles.split}>
            <View style={[styles.card, { flex: 1.2, minWidth: 290 }]}>
              <Text style={styles.cardTitle}>Payroll History ({runRows.length})</Text>
              {runRows.length === 0 ? (
                <EmptyState
                  icon="people"
                  title="No payroll runs yet"
                  body="Verify the school tax profile, add active employees to the staff register, then prepare your first monthly run."
                />
              ) : (
                <View style={styles.list}>
                  {runRows.map((r) => {
                    const selected = selectedRunId === r.id;
                    const approved = r.status === 'APPROVED';
                    return (
                      <Pressable accessibilityRole="button" accessibilityState={{ selected }}
                        key={r.id}
                        style={[styles.rowCard, selected && styles.rowCardSelected]}
                        onPress={() => setSelectedRunId(r.id)}>
                        <View style={styles.rowMain}>
                          <View style={styles.titleLine}>
                            <Text style={styles.bold}>{r.month}</Text>
                            <View
                              style={[
                                styles.badge,
                                { backgroundColor: approved ? Maple.successSoft : Maple.warningSoft },
                              ]}>
                              <Text style={[styles.badgeText, { color: approved ? Maple.successText : Maple.warningText }]}>
                                {r.status}
                              </Text>
                            </View>
                          </View>
                          <Text style={styles.meta}>
                            {r.staff} staff · Gross {ugx(r.gross_ugx)}
                          </Text>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={styles.amount}>{ugx(r.net_ugx)}</Text>
                          <Text style={styles.meta}>Net pay</Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>

            {selectedRunId !== null ? (
              <View style={[styles.card, { flex: 1.5, minWidth: 320 }]}>
                <View style={styles.cardHead}>
                  <Text style={styles.cardTitle}>
                    {runDetail.data ? `Payroll Run ${runDetail.data.month}` : 'Run Breakdown'}
                  </Text>
                  <Button label="Close" variant="secondary" onPress={() => setSelectedRunId(null)} />
                </View>
                {runDetail.isLoading ? (
                  <Loading label="Loading payroll run" />
                ) : runDetail.isError ? (
                  <ErrorText message={runDetail.error instanceof Error ? runDetail.error.message : 'Could not load run.'} />
                ) : runDetail.data ? (
                  <View style={styles.stack}>
                    <View style={styles.summaryGrid}>
                      <View style={styles.miniStat}>
                        <Text style={styles.meta}>Gross Pay</Text>
                        <Text style={styles.bold}>{ugx(runDetail.data.gross_ugx)}</Text>
                      </View>
                      <View style={styles.miniStat}>
                        <Text style={styles.meta}>Net Staff Pay</Text>
                        <Text style={[styles.bold, { color: Maple.successText }]}>{ugx(runDetail.data.net_ugx)}</Text>
                      </View>
                      <View style={styles.miniStat}>
                        <Text style={styles.meta}>PAYE + NSSF + LST</Text>
                        <Text style={[styles.bold, { color: BLUE }]}>{ugx(runDetail.data.statutory_ugx)}</Text>
                      </View>
                      <View style={styles.miniStat}>
                        <Text style={styles.meta}>Total Employer Cost</Text>
                        <Text style={styles.bold}>{ugx(runDetail.data.cost_ugx)}</Text>
                      </View>
                    </View>

                    <Text style={styles.meta}>
                      Prepared by {runDetail.data.prepared_by}
                      {runDetail.data.approved_by ? ` · Approved by ${runDetail.data.approved_by}` : ''}
                    </Text>

                    {runDetail.data.status === 'DRAFT' ? (
                      <View style={styles.actionRow}>
                        <Button
                          label="Approve & Post to Ledger"
                          icon="check"
                          onPress={() => void onApproveRun(runDetail.data.id)}
                        />
                      </View>
                    ) : (
                      <View style={styles.stack}>
                        <View style={styles.actionRow}>
                          <Button
                            label="Disbursement CSV"
                            icon="download"
                            variant="secondary"
                            onPress={() => void onDownload(runDetail.data.id, runDetail.data.month, 'disbursement.csv')}
                          />
                          <Button
                            label="URA PAYE CSV"
                            icon="download"
                            variant="secondary"
                            onPress={() => void onDownload(runDetail.data.id, runDetail.data.month, 'paye-return.csv')}
                          />
                          <Button
                            label="NSSF CSV"
                            icon="download"
                            variant="secondary"
                            onPress={() => void onDownload(runDetail.data.id, runDetail.data.month, 'nssf-schedule.csv')}
                          />
                          <Button
                            label="Payslips PDF"
                            icon="doc"
                            onPress={() => void onDownload(runDetail.data.id, runDetail.data.month, 'payslips.pdf')}
                          />
                        </View>

                        {runDetail.data.remittance ? (
                          <View style={styles.remittedBox}>
                            <Icon name="check" size={16} color={GREEN} />
                            <Text style={styles.remittedText}>
                              Statutory remittance recorded · URA PRN {runDetail.data.remittance.ura_prn} · NSSF{' '}
                              {runDetail.data.remittance.nssf_receipt} (by {runDetail.data.remittance.remitted_by})
                            </Text>
                          </View>
                        ) : (
                          <View style={styles.remitForm}>
                            <Text style={styles.bold}>Record URA & NSSF Remittance</Text>
                            <View style={styles.formGrid}>
                              <TextInput
                                style={[styles.input, { flex: 1, minWidth: 160 }]}
                                value={uraPrn}
                                onChangeText={setUraPrn}
                                placeholder="URA PRN (e.g. 226001234567)"
                                placeholderTextColor={MUTED}
                              />
                              <TextInput
                                style={[styles.input, { flex: 1, minWidth: 160 }]}
                                value={nssfReceipt}
                                onChangeText={setNssfReceipt}
                                placeholder="NSSF Receipt #"
                                placeholderTextColor={MUTED}
                              />
                            </View>
                            {remitErr ? <ErrorText message={remitErr} /> : null}
                            <Button
                              label="Post Statutory Remittance"
                              icon="check"
                              onPress={() => void onRemitRun(runDetail.data.id)}
                            />
                          </View>
                        )}
                      </View>
                    )}

                    {/* Employee lines */}
                    <View style={styles.linesBox}>
                      {runDetail.data.lines.map((l) => (
                        <View key={l.employee_id} style={styles.lineRow}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.bold}>{l.full_name}</Text>
                            <Text style={styles.meta}>
                              Gross {ugx(l.gross_ugx)} · PAYE {ugx(l.paye_ugx)} · NSSF {ugx(l.employee_nssf_ugx)}
                              {l.lst_ugx > 0 ? ` · LST ${ugx(l.lst_ugx)}` : ''}
                            </Text>
                          </View>
                          <Text style={styles.bold}>{ugx(l.net_ugx)}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        </View>
      ) : null}

      {/* TAB 2: Staff Register */}
      {tab === 'Staff Register' ? (
        <View style={styles.stack}>
          {showAddEmp ? (
            <View style={styles.card}>
              <View style={styles.cardHead}>
                <Text style={styles.cardTitle}>Add Employee to Payroll Register</Text>
                <Button label="Close" variant="secondary" onPress={() => setShowAddEmp(false)} />
              </View>
              <View style={styles.formGrid}>
                <View style={styles.field}>
                  <Text style={styles.label}>Full Name</Text>
                  <TextInput style={styles.input} value={empName} onChangeText={setEmpName} placeholder="e.g. Grace Namusoke" placeholderTextColor={MUTED} />
                </View>
                <View style={styles.field}>
                  <Text style={styles.label}>National ID (NIN)</Text>
                  <TextInput style={styles.input} value={empNationalId} onChangeText={setEmpNationalId} placeholder="CF90012345ABCD" placeholderTextColor={MUTED} autoCapitalize="characters" />
                </View>
                <View style={styles.field}>
                  <Text style={styles.label}>URA TIN (10 digits, optional)</Text>
                  <TextInput style={styles.input} value={empTin} onChangeText={setEmpTin} placeholder="1001234567" placeholderTextColor={MUTED} keyboardType="numeric" />
                </View>
                <View style={styles.field}>
                  <Text style={styles.label}>NSSF Number (optional)</Text>
                  <TextInput style={styles.input} value={empNssf} onChangeText={setEmpNssf} placeholder="NSSF-123456" placeholderTextColor={MUTED} />
                </View>
                <View style={styles.field}>
                  <Text style={styles.label}>Base Monthly Salary (UGX)</Text>
                  <TextInput style={styles.input} value={empSalary} onChangeText={setEmpSalary} placeholder="1200000" placeholderTextColor={MUTED} keyboardType="numeric" />
                </View>
                <View style={styles.field}>
                  <Text style={styles.label}>Payout Account / Mobile Money #</Text>
                  <TextInput style={styles.input} value={empAccount} onChangeText={setEmpAccount} placeholder="9030012345678" placeholderTextColor={MUTED} />
                </View>
              </View>
              <View style={styles.inlineRow}>
                <Pressable accessibilityRole="button" accessibilityState={{ selected: empResidency === 'RESIDENT' }}
                  style={[styles.chip, empResidency === 'RESIDENT' && styles.chipOn]}
                  onPress={() => setEmpResidency('RESIDENT')}>
                  <Text style={[styles.chipText, empResidency === 'RESIDENT' && styles.chipTextOn]}>Resident</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityState={{ selected: empResidency === 'NON_RESIDENT' }}
                  style={[styles.chip, empResidency === 'NON_RESIDENT' && styles.chipOn]}
                  onPress={() => setEmpResidency('NON_RESIDENT')}>
                  <Text style={[styles.chipText, empResidency === 'NON_RESIDENT' && styles.chipTextOn]}>Non-Resident</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityState={{ selected: empChannel === 'BANK' }}
                  style={[styles.chip, empChannel === 'BANK' && styles.chipOn]}
                  onPress={() => setEmpChannel('BANK')}>
                  <Text style={[styles.chipText, empChannel === 'BANK' && styles.chipTextOn]}>Bank Transfer</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityState={{ selected: empChannel === 'MOBILE_MONEY' }}
                  style={[styles.chip, empChannel === 'MOBILE_MONEY' && styles.chipOn]}
                  onPress={() => setEmpChannel('MOBILE_MONEY')}>
                  <Text style={[styles.chipText, empChannel === 'MOBILE_MONEY' && styles.chipTextOn]}>Mobile Money</Text>
                </Pressable>
              </View>
              {empErr ? <ErrorText message={empErr} /> : null}
              <View style={styles.formActions}>
                <Button
                  label={act.addEmployee.isPending ? 'Saving...' : 'Add to Register'}
                  icon="check"
                  onPress={() => void onAddEmployee()}
                  disabled={act.addEmployee.isPending}
                />
              </View>
            </View>
          ) : null}

          <View style={styles.card}>
            <View style={styles.cardHead}>
              <Text style={styles.cardTitle}>Staff Register ({empRows.length})</Text>
              {!showAddEmp ? <Button label="Add Employee" icon="plus" onPress={() => setShowAddEmp(true)} /> : null}
            </View>
            {empRows.length === 0 ? (
              <EmptyState
                icon="people"
                title="No staff on payroll register"
                body="Add teachers and administrative staff with their monthly base salary, NIN, TIN, and payout details."
              />
            ) : (
              <View style={styles.list}>
                {empRows.map((e) => (
                  <View key={e.id} style={styles.rowCard}>
                    <View style={styles.rowMain}>
                      <View style={styles.titleLine}>
                        <Text style={styles.bold}>{e.full_name}</Text>
                        <View
                          style={[
                            styles.badge,
                            { backgroundColor: e.active ? Maple.successSoft : SOFT },
                          ]}>
                          <Text style={[styles.badgeText, { color: e.active ? Maple.successText : MUTED }]}>
                            {e.active ? 'Active' : 'Inactive'}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.meta}>
                        NIN {e.national_id}
                        {e.tin ? ` · TIN ${e.tin}` : ''}
                        {e.nssf_number ? ` · NSSF ${e.nssf_number}` : ''} · {e.residency}
                      </Text>
                      <Text style={styles.meta}>
                        {e.payout_channel.replace('_', ' ')} · {e.payout_account}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 6 }}>
                      <Text style={styles.amount}>{ugx(e.base_salary_ugx)}</Text>
                      <Button
                        label={e.active ? 'Deactivate' : 'Reactivate'}
                        variant="secondary"
                        onPress={() =>
                          void act.toggleEmployeeActive
                            .mutateAsync({ id: e.id, active: !e.active })
                            .then(() => toast(`${e.full_name} updated.`))
                            .catch((err) => toast(err instanceof Error ? err.message : 'Could not update employee.'))
                        }
                      />
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        </View>
      ) : null}

      {/* TAB 3: Tax Profile */}
      {tab === 'Tax Profile' ? (
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={styles.cardTitle}>School Statutory Tax Profile</Text>
            {taxProfile.data && !taxProfile.data.verified ? (
              <Button label="Verify Tax Profile" icon="shield" onPress={() => void onVerifyTaxProfile()} />
            ) : null}
          </View>
          <Text style={styles.meta}>
            The Bursar records the school’s URA TIN and NSSF Employer Code; the Director or Head Teacher verifies it to unlock monthly payroll runs.
          </Text>

          <View style={styles.inlineRow}>
            {LEGAL_FORMS.map((f) => {
              const on = legalForm === f.key;
              return (
                <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} key={f.key} style={[styles.chip, on && styles.chipOn]} onPress={() => setLegalForm(f.key)}>
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{f.label}</Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.formGrid}>
            <View style={styles.field}>
              <Text style={styles.label}>URA TIN (10 digits)</Text>
              <TextInput style={styles.input} value={schoolTin} onChangeText={setSchoolTin} placeholder="1001234567" placeholderTextColor={MUTED} keyboardType="numeric" />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>NSSF Employer Code</Text>
              <TextInput style={styles.input} value={nssfCode} onChangeText={setNssfCode} placeholder="NSSF-EMP-001" placeholderTextColor={MUTED} />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>LST Month (0 = Jul–Oct instalments, or 1–12)</Text>
              <TextInput style={styles.input} value={lstMonth} onChangeText={setLstMonth} placeholder="0" placeholderTextColor={MUTED} keyboardType="numeric" />
            </View>
          </View>

          {legalForm === 'EXEMPT_ORGANISATION' ? (
            <View style={styles.formGrid}>
              <View style={styles.field}>
                <Text style={styles.label}>URA Sec. 2(bb)/21 Ruling Reference</Text>
                <TextInput style={styles.input} value={exemptionRef} onChangeText={setExemptionRef} placeholder="URA/EXEMPT/2026/001" placeholderTextColor={MUTED} />
              </View>
              <View style={styles.field}>
                <Text style={styles.label}>Ruling Expiry (YYYY-MM-DD)</Text>
                <TextInput style={styles.input} value={exemptionExpiry} onChangeText={setExemptionExpiry} placeholder="2027-06-30" placeholderTextColor={MUTED} />
              </View>
            </View>
          ) : null}

          <Pressable accessibilityRole="button" accessibilityState={{ selected: vatRegistered }} style={[styles.chip, vatRegistered && styles.chipOn, { alignSelf: 'flex-start' }]} onPress={() => setVatRegistered(!vatRegistered)}>
            <Text style={[styles.chipText, vatRegistered && styles.chipTextOn]}>
              {vatRegistered ? '✓ VAT Registered' : 'Not VAT Registered (tap to toggle)'}
            </Text>
          </Pressable>

          {taxErr ? <ErrorText message={taxErr} /> : null}
          <View style={styles.formActions}>
            <Button
              label={act.saveTaxProfile.isPending ? 'Saving...' : 'Save Tax Profile'}
              icon="check"
              onPress={() => void onSaveTaxProfile()}
              disabled={act.saveTaxProfile.isPending}
            />
          </View>
        </View>
      ) : null}
    </View>
  );

  return wide ? (
    <BooksDesk a={frameData} sub={TITLE} search="Search payroll, staff, expenses, or vendors...">
      <BooksHead
        a={frameData}
        title={TITLE}
        subtitle={SUBTITLE}
        period={period}
        actions={
          <View style={styles.headActions}>
            <Button
              label="Refresh"
              icon="sync"
              variant="secondary"
              onPress={() => {
                void employees.refetch();
                void runs.refetch();
                void taxProfile.refetch();
              }}
            />
            <Button
              label="Add Employee"
              icon="plus"
              onPress={() => {
                setTab('Staff Register');
                setShowAddEmp(true);
              }}
            />
          </View>
        }
      />
      {content}
    </BooksDesk>
  ) : (
    <AdminPhone me={person}>
      <PageHead title={TITLE} subtitle="Staff register, monthly payroll runs, and statutory returns." phone />
      {content}
    </AdminPhone>
  );
}

export function LivePayroll() {
  const me = useMe();
  const unread = useUnreadCount();
  const school = me.data ? financeSchools(me.data.memberships)[0] : undefined;
  if (me.data && !school) {
    return (
      <Screen title={TITLE}>
        <EmptyState
          icon="people"
          title="For the school's finance team"
          body="The school's director, headteacher, bursar and finance officers manage payroll here."
        />
      </Screen>
    );
  }
  if (!school || !me.data) return <Loading label="Loading your school" />;
  const person = { ...adminMe(me.data, school.id, unread.data ?? 0), avatar: undefined };
  return <SchoolPayrollView key={school.id} school={school} person={person} />;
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
  tabRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tabPill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: WHITE, borderWidth: 1, borderColor: LINE },
  tabPillOn: { backgroundColor: NAVY, borderColor: NAVY },
  tabText: { fontSize: 13, fontWeight: '700', color: BODY },
  tabTextOn: { color: WHITE },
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
  inlineRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  split: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' },
  list: { gap: 10 },
  rowCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: WHITE,
  },
  rowCardSelected: { borderColor: BLUE, backgroundColor: Maple.subtle },
  rowMain: { flex: 1, minWidth: 200, gap: 4 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  bold: { fontSize: 14, fontWeight: '700', color: NAVY },
  meta: { fontSize: 12, color: MUTED },
  amount: { fontSize: 16, fontWeight: '800', color: NAVY, fontVariant: ['tabular-nums'] },
  summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  miniStat: { flex: 1, minWidth: 120, backgroundColor: SOFT, borderRadius: 10, padding: 10, gap: 3 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  remittedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 10,
    backgroundColor: Maple.successSoft,
  },
  remittedText: { fontSize: 13, fontWeight: '600', color: Maple.successText, flex: 1 },
  remitForm: { gap: 10, padding: 12, borderRadius: 10, backgroundColor: SOFT, borderWidth: 1, borderColor: LINE },
  linesBox: { borderTopWidth: 1, borderTopColor: LINE, paddingTop: 10, gap: 8 },
  lineRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: LINE },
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
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  chipOn: { borderColor: BLUE, backgroundColor: Maple.blueSoft },
  chipText: { fontSize: 12, fontWeight: '600', color: BODY },
  chipTextOn: { color: BLUE, fontWeight: '700' },
  formActions: { flexDirection: 'row', justifyContent: 'flex-end' },
});
