/**
 * Maple Command › Finance › Treasury on live Go API + PostgreSQL ledger data.
 *
 * Displays daily clearing & wallet-segregation controls, automated payout freeze state,
 * and interactive forms to record provider settlements and daily Study Credits sweeps.
 */
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { FinDesk, FinHead, type FinMe, FinPanel, FinPhone, FinStats, FinTabs, type Promo } from '@/features/command/finance/FinKit';
import type { Kpi } from '@/features/command/kit/CmdParts';
import { BLUE, BODY, GREEN, LINE, MUTED, NAVY, RED, SOFT, WHITE } from '@/features/portal/tokens';
import { useMe } from '@/lib/auth/auth-context';
import { useUnreadCount } from '@/lib/inbox/queries';
import { toast } from '@/lib/toast';
import { Categorical, Maple } from '@/constants/maple';

import {
  type SettlementAccount,
  type SettlementMethod,
  useTreasury,
  useTreasuryActions,
} from './treasury-api';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };
const SEARCH = 'Search treasury controls, settlements, or sweeps...';
const TABS = ['Controls & Status', 'Record Settlement', 'Daily Sweep'] as const;
type Tab = (typeof TABS)[number];

const METHODS: readonly { key: SettlementMethod; label: string }[] = [
  { key: 'mtn_momo', label: 'MTN Mobile Money' },
  { key: 'airtel_money', label: 'Airtel Money' },
  { key: 'card', label: 'Card Clearing' },
];

const ACCOUNTS: readonly { key: SettlementAccount; label: string; hint: string }[] = [
  { key: 'wallet', label: 'Segregated Wallet Bank', hint: 'Study Credits top-ups held in trust' },
  { key: 'operating', label: 'Operating Bank', hint: 'Tuition, fees & platform revenue' },
];

const TREASURY_PROMO: Promo = {
  icon: 'shield',
  color: Categorical.teal,
  title: 'Segregated Trust Ledger',
  body: 'Every provider settlement and daily wallet sweep posts an idempotent double-entry journal locked against treasury concurrency.',
};

function ugx(n: number): string {
  const abs = Math.abs(Math.round(n));
  const formatted = `UGX ${abs.toLocaleString('en-US')}`;
  return n < 0 ? `-${formatted}` : formatted;
}

export function LiveTreasury() {
  const { wide } = useShell();
  const me = useMe();
  const unread = useUnreadCount();
  const q = useTreasury();
  const { recordSettlement, recordSweep } = useTreasuryActions();

  const [tab, setTab] = useState<Tab>('Controls & Status');

  // Settlement form state
  const [settleRef, setSettleRef] = useState('');
  const [settleMethod, setSettleMethod] = useState<SettlementMethod>('mtn_momo');
  const [settleAccount, setSettleAccount] = useState<SettlementAccount>('wallet');
  const [settleAmount, setSettleAmount] = useState('');
  const [settleErr, setSettleErr] = useState<string | null>(null);
  const [settleOk, setSettleOk] = useState<string | null>(null);

  // Sweep form state
  const [sweepRef, setSweepRef] = useState('');
  const [sweepDirection, setSweepDirection] = useState<'in' | 'out'>('in');
  const [sweepAmount, setSweepAmount] = useState('');
  const [sweepErr, setSweepErr] = useState<string | null>(null);
  const [sweepOk, setSweepOk] = useState<string | null>(null);

  const person: FinMe = {
    name: me.data?.full_name ?? '',
    role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff',
    notifications: unread.data ?? 0,
  };
  const frame = { platformFinance: { me: person } };

  const data = q.data;

  const kpis = useMemo<readonly Kpi[]>(() => {
    if (!data) return [];
    const passed = data.controls.filter((c) => c.passed).length;
    const total = data.controls.length;
    const allPass = total > 0 && passed === total;
    const sweepHint =
      data.sweep_ugx > 0
        ? 'Transfer to wallet bank'
        : data.sweep_ugx < 0
          ? 'Release to operating bank'
          : 'Balanced today';
    const marginPct = `${(data.margin * 100).toFixed(2)}%`;

    return [
      {
        label: 'Payouts Gate',
        value: data.payouts_frozen ? 'Frozen' : 'Active',
        caption: data.freeze_now ? 'Freeze flag triggered' : 'Clearing healthy',
        icon: data.payouts_frozen ? 'lock' : 'shield',
        tone: data.payouts_frozen || data.freeze_now ? 'red' : 'green',
        valueTone: data.payouts_frozen ? 'red' : 'green',
      },
      {
        label: 'Daily Controls',
        value: `${passed} / ${total}`,
        caption: allPass ? 'All controls passed' : `${total - passed} need attention`,
        icon: 'check',
        tone: allPass ? 'green' : 'orange',
        valueTone: allPass ? 'green' : 'orange',
      },
      {
        label: 'Daily Wallet Sweep',
        value: ugx(data.sweep_ugx),
        caption: sweepHint,
        icon: 'wallet',
        tone: 'blue',
      },
      {
        label: 'Wallet Coverage Margin',
        value: marginPct,
        caption: 'Segregated bank vs liability',
        icon: 'chart',
        tone: data.margin >= 0 ? 'purple' : 'red',
      },
    ];
  }, [data]);

  const onSubmitSettlement = async () => {
    setSettleErr(null);
    setSettleOk(null);
    const amount = Number(settleAmount.replace(/[^0-9]/g, ''));
    if (!settleRef.trim()) {
      setSettleErr('Enter a provider settlement reference (3 to 40 letters, digits or dashes).');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setSettleErr('Enter a settlement amount above zero in UGX.');
      return;
    }
    try {
      const res = await recordSettlement.mutateAsync({
        reference: settleRef.trim(),
        method: settleMethod,
        account: settleAccount,
        amount_ugx: Math.round(amount),
      });
      const msg = `Settlement ${res.reference} (${ugx(res.amount_ugx)}) posted to ${res.account === 'wallet' ? 'Segregated Wallet Bank' : 'Operating Bank'}.`;
      setSettleOk(msg);
      toast(msg);
      setSettleRef('');
      setSettleAmount('');
    } catch (e) {
      setSettleErr(e instanceof Error ? e.message : 'Could not record provider settlement.');
    }
  };

  const onSubmitSweep = async () => {
    setSweepErr(null);
    setSweepOk(null);
    const raw = Number(sweepAmount.replace(/[^0-9]/g, ''));
    if (!sweepRef.trim()) {
      setSweepErr('Enter a bank transfer reference (3 to 40 letters, digits or dashes).');
      return;
    }
    if (!Number.isFinite(raw) || raw <= 0) {
      setSweepErr('Enter a transfer amount above zero in UGX.');
      return;
    }
    const signed = sweepDirection === 'in' ? Math.round(raw) : -Math.round(raw);
    try {
      const res = await recordSweep.mutateAsync({
        reference: sweepRef.trim(),
        amount_ugx: signed,
      });
      const msg = `Sweep ${res.reference} (${ugx(res.amount_ugx)}) posted to the treasury ledger.`;
      setSweepOk(msg);
      toast(msg);
      setSweepRef('');
      setSweepAmount('');
    } catch (e) {
      setSweepErr(e instanceof Error ? e.message : 'Could not record treasury sweep.');
    }
  };

  const actions = (
    <View style={styles.headActions}>
      <Button label="Refresh Controls" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
      <Button label="Record Settlement" icon="plus" onPress={() => setTab('Record Settlement')} />
    </View>
  );
  const body = q.isLoading ? (
    <Loading label="Loading treasury controls" />
  ) : q.isError || !data ? (
    <View style={styles.state}>
      <ErrorText message={q.error instanceof Error ? q.error.message : 'Could not load treasury controls.'} />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <View style={styles.content}>
      {/* A phone's frame has already drawn the page's heading. */}
      {wide ? (
        <FinHead
          title="Treasury & Clearing Controls"
          subtitle="Segregated wallet reconciliation, clearing rail settlements, and daily sweep journals."
          right={actions}
        />
      ) : (
        actions
      )}

      <FinStats items={kpis} phone={!wide} title="Treasury Snapshot" />

      <FinTabs tabs={TABS} active={tab} onChange={(next) => setTab(next as Tab)} phone={!wide} />

      {tab === 'Controls & Status' ? (
        <FinPanel
          icon="shield"
          title="Daily Automated Controls"
          right={
            <View style={[styles.badge, { backgroundColor: data.freeze_now ? Maple.errorSoft : Maple.successSoft }]}>
              <Text style={[styles.badgeText, { color: data.freeze_now ? RED : Maple.successText }]}>
                {data.freeze_now ? 'Freeze Recommended' : 'Controls Balanced'}
              </Text>
            </View>
          }>
          {data.controls.length === 0 ? (
            <Text style={styles.muted}>No treasury controls were returned by the ledger.</Text>
          ) : (
            <View style={styles.table}>
              <View style={styles.tableHead}>
                <Text style={[styles.th, styles.colName]}>Control</Text>
                <Text style={[styles.th, styles.colStatus]}>Status</Text>
                <Text style={[styles.th, styles.colVariance]}>Variance</Text>
                {wide ? <Text style={[styles.th, styles.colDetail]}>Detail</Text> : null}
              </View>
              {data.controls.map((c) => (
                <View key={c.name} style={styles.tr}>
                  <View style={styles.colName}>
                    <Text style={styles.cellBold}>{c.name}</Text>
                    {!wide && c.detail ? <Text style={styles.cellSub}>{c.detail}</Text> : null}
                  </View>
                  <View style={styles.colStatus}>
                    <View style={[styles.pill, { backgroundColor: c.passed ? Maple.successSoft : Maple.errorSoft }]}>
                      <Icon name={c.passed ? 'check' : 'alert'} size={13} color={c.passed ? GREEN : RED} />
                      <Text style={[styles.pillText, { color: c.passed ? Maple.successText : RED }]}>
                        {c.passed ? 'Passed' : 'Failed'}
                      </Text>
                    </View>
                  </View>
                  <Text style={[styles.cellMono, styles.colVariance, c.variance !== 0 && { color: RED }]}>
                    {ugx(c.variance)}
                  </Text>
                  {wide ? <Text style={[styles.cellBody, styles.colDetail]}>{c.detail || '—'}</Text> : null}
                </View>
              ))}
            </View>
          )}
        </FinPanel>
      ) : null}

      {tab === 'Record Settlement' ? (
        <FinPanel icon="balance" title="Record Provider Clearing Settlement">
          <Text style={styles.helper}>
            Post a confirmed Mobile Money or Card payout from clearing into the segregated wallet bank (Study Credits) or the operating bank. Each reference is idempotent and cannot exceed the balance waiting in clearing.
          </Text>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Settlement Reference</Text>
            <TextInput
              style={styles.input}
              value={settleRef}
              onChangeText={setSettleRef}
              placeholder="e.g. MTN-STL-20261220"
              placeholderTextColor={MUTED}
              autoCapitalize="characters"
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Payment Rail</Text>
            <View style={styles.choiceRow}>
              {METHODS.map((m) => {
                const on = settleMethod === m.key;
                return (
                  <Pressable
                    key={m.key}
                    style={[styles.choiceChip, on && styles.choiceChipOn]}
                    onPress={() => setSettleMethod(m.key)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}>
                    <Text style={[styles.choiceText, on && styles.choiceTextOn]}>{m.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Destination Bank Account</Text>
            <View style={styles.choiceRow}>
              {ACCOUNTS.map((a) => {
                const on = settleAccount === a.key;
                return (
                  <Pressable
                    key={a.key}
                    style={[styles.accountCard, on && styles.accountCardOn]}
                    onPress={() => setSettleAccount(a.key)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}>
                    <Text style={[styles.choiceText, on && styles.choiceTextOn]}>{a.label}</Text>
                    <Text style={styles.accountHint}>{a.hint}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Amount Settled (UGX)</Text>
            <TextInput
              style={styles.input}
              value={settleAmount}
              onChangeText={setSettleAmount}
              placeholder="e.g. 500000"
              placeholderTextColor={MUTED}
              keyboardType="numeric"
            />
          </View>

          {settleErr ? <ErrorText message={settleErr} /> : null}
          {settleOk ? (
            <View style={styles.successBox}>
              <Icon name="check" size={16} color={GREEN} />
              <Text style={styles.successText}>{settleOk}</Text>
            </View>
          ) : null}

          <View style={styles.submitRow}>
            <Button
              label={recordSettlement.isPending ? 'Posting Settlement...' : 'Post Clearing Settlement'}
              icon="check"
              onPress={() => void onSubmitSettlement()}
              disabled={recordSettlement.isPending}
            />
          </View>
        </FinPanel>
      ) : null}

      {tab === 'Daily Sweep' ? (
        <FinPanel icon="sync" title="Record Daily Segregated Wallet Sweep">
          <Text style={styles.helper}>
            Record the bank transfer executed for today’s Study Credits sweep. Recommended net sweep right now: <Text style={styles.cellBold}>{ugx(data.sweep_ugx)}</Text>.
          </Text>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Sweep Direction</Text>
            <View style={styles.choiceRow}>
              <Pressable
                style={[styles.choiceChip, sweepDirection === 'in' && styles.choiceChipOn]}
                onPress={() => setSweepDirection('in')}
                accessibilityRole="radio"
                accessibilityState={{ checked: sweepDirection === 'in' }}>
                <Text style={[styles.choiceText, sweepDirection === 'in' && styles.choiceTextOn]}>
                  Operating → Segregated Wallet (+)
                </Text>
              </Pressable>
              <Pressable
                style={[styles.choiceChip, sweepDirection === 'out' && styles.choiceChipOn]}
                onPress={() => setSweepDirection('out')}
                accessibilityRole="radio"
                accessibilityState={{ checked: sweepDirection === 'out' }}>
                <Text style={[styles.choiceText, sweepDirection === 'out' && styles.choiceTextOn]}>
                  Segregated Wallet → Operating (−)
                </Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Bank Transfer Reference</Text>
            <TextInput
              style={styles.input}
              value={sweepRef}
              onChangeText={setSweepRef}
              placeholder="e.g. SWEEP-20261220-01"
              placeholderTextColor={MUTED}
              autoCapitalize="characters"
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Transfer Amount (UGX)</Text>
            <TextInput
              style={styles.input}
              value={sweepAmount}
              onChangeText={setSweepAmount}
              placeholder={data.sweep_ugx !== 0 ? String(Math.abs(data.sweep_ugx)) : 'e.g. 250000'}
              placeholderTextColor={MUTED}
              keyboardType="numeric"
            />
          </View>

          {sweepErr ? <ErrorText message={sweepErr} /> : null}
          {sweepOk ? (
            <View style={styles.successBox}>
              <Icon name="check" size={16} color={GREEN} />
              <Text style={styles.successText}>{sweepOk}</Text>
            </View>
          ) : null}

          <View style={styles.submitRow}>
            <Button
              label={recordSweep.isPending ? 'Posting Sweep...' : 'Post Treasury Sweep'}
              icon="check"
              onPress={() => void onSubmitSweep()}
              disabled={recordSweep.isPending}
            />
          </View>
        </FinPanel>
      ) : null}
    </View>
  );

  return wide ? (
    <FinDesk c={frame} sub="Treasury" search={SEARCH} promo={TREASURY_PROMO}>
      {body}
    </FinDesk>
  ) : (
    <FinPhone c={frame} title="Treasury" subtitle="Clearing controls, settlements, and wallet sweeps.">
      {body}
    </FinPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start', paddingVertical: 16 },
  content: { gap: 18 },
  headActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  badgeText: { fontSize: 12, fontWeight: '700' },
  muted: { fontSize: 14, color: MUTED },
  table: { borderWidth: 1, borderColor: LINE, borderRadius: 10, overflow: 'hidden' },
  tableHead: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: SOFT,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: LINE,
    gap: 12,
  },
  th: { fontSize: 12, fontWeight: '700', color: MUTED, textTransform: 'uppercase' },
  tr: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: LINE,
    gap: 12,
    backgroundColor: WHITE,
  },
  colName: { flex: 2, minWidth: 140 },
  colStatus: { width: 110 },
  colVariance: { width: 130, textAlign: 'right' },
  colDetail: { flex: 2.5, minWidth: 180 },
  cellBold: { fontSize: 14, fontWeight: '700', color: NAVY },
  cellSub: { fontSize: 12, color: MUTED, marginTop: 2 },
  cellMono: { fontSize: 13, fontWeight: '700', color: NAVY, fontVariant: ['tabular-nums'] },
  cellBody: { fontSize: 13, color: BODY },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 },
  pillText: { fontSize: 12, fontWeight: '700' },
  helper: { fontSize: 14, color: BODY, lineHeight: 20, marginBottom: 14 },
  fieldGroup: { gap: 6, marginBottom: 14 },
  label: { fontSize: 13, fontWeight: '700', color: NAVY },
  input: {
    borderWidth: 1,
    borderColor: LINE,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: NAVY,
    backgroundColor: WHITE,
    maxWidth: 460,
  },
  choiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  choiceChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: WHITE,
  },
  choiceChipOn: { borderColor: BLUE, backgroundColor: Maple.blueSoft },
  choiceText: { fontSize: 13, fontWeight: '600', color: BODY },
  choiceTextOn: { color: BLUE, fontWeight: '700' },
  accountCard: {
    flex: 1,
    minWidth: 210,
    maxWidth: 320,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: WHITE,
    gap: 4,
  },
  accountCardOn: { borderColor: BLUE, backgroundColor: Maple.blueSoft },
  accountHint: { fontSize: 12, color: MUTED },
  submitRow: { flexDirection: 'row', marginTop: 8 },
  successBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 10,
    backgroundColor: Maple.successSoft,
    marginBottom: 12,
  },
  successText: { fontSize: 13, fontWeight: '600', color: Maple.successText, flex: 1 },
});
