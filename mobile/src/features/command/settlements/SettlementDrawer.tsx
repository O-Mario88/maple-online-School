/**
 * A settlement batch opened from the Settlements page, in the drawer the approved mockup draws ("Review
 * difference"): the batch's provider, day and payments, the bank account, what was expected, what reached the bank
 * and the difference. What the admin can do depends on the batch:
 * - waiting for its deposit: record what reached the bank (Record deposit);
 * - matched with a difference not yet explained: resolve it (a shortfall is the provider's deduction, booked to 5010;
 *   an excess waits in 2190 Unidentified Receipts) or escalate it to the provider, each with an explanation;
 * - reconciled: read what happened.
 * Every action goes to the Go API; its refusal, if any, is shown in its own words.
 */
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Modal } from '@/components/ui/Modal';
import { Maple } from '@/constants/maple';
import { BODY, LINE, MUTED, NAVY, WHITE } from '@/features/portal/tokens';
import { toast } from '@/lib/toast';

import { diffColor, ProviderMark, StatusPill } from './SettlementParts';
import { num, type SettlementRow, toReview } from './settlements-model';

export interface SettlementActions {
  sync: () => Promise<{ created?: number; error?: string }>;
  match: (ref: string, deposit: number) => Promise<string | undefined>;
  resolve: (ref: string, note: string) => Promise<string | undefined>;
  escalate: (ref: string, note: string) => Promise<string | undefined>;
}

type Choice = 'resolve' | 'escalate';
const MAX_NOTE = 300;

/** "12 Dec 2026" from "2026-12-12". */
function longDay(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

const ugx = (n: number) => `UGX ${num(n)}`;

export function SettlementDrawer({ row, pending, actions, wide, onClose }: { row: SettlementRow; pending: readonly SettlementRow[]; actions: SettlementActions; wide: boolean; onClose: () => void }) {
  const [picked, setPicked] = useState(row);
  const r = picked;
  const reviewing = r.status === 'Variance';
  const recording = r.status === 'Pending match';
  const [choice, setChoice] = useState<Choice>('resolve');
  const [note, setNote] = useState('');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const review = toReview(r);
  const title = reviewing ? 'Review difference' : recording ? 'Record deposit' : 'Settlement batch';

  const submit = async () => {
    setError(null);
    let err: string | undefined;
    if (recording) {
      const n = Number(amount.replace(/[^0-9]/g, ''));
      if (!n) return setError('Enter the amount that reached the bank.');
      setBusy(true);
      err = await actions.match(r.ref, n);
      if (!err) toast(n === r.expected ? `${r.ref} reconciled.` : `${r.ref} matched with a difference of UGX ${num(n - r.expected)}.`);
    } else {
      const text = note.trim();
      if (choice === 'resolve' && !text) return setError('Explain the difference before resolving it.');
      setBusy(true);
      err = choice === 'resolve' ? await actions.resolve(r.ref, text) : await actions.escalate(r.ref, text);
      if (!err) toast(choice === 'resolve' ? `${r.ref} reconciled.` : `${r.ref} sent to ${r.provider}'s settlement support.`);
    }
    setBusy(false);
    if (err) return setError(err);
    onClose();
  };

  const action = recording ? 'Match deposit' : choice === 'resolve' ? 'Resolve difference' : 'Escalate to provider';
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <View style={styles.scrim}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        <View style={styles.panel} accessibilityViewIsModal>
          <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={styles.scroll} contentContainerStyle={styles.body}>
            <View style={styles.crumbs}>
              <Text style={styles.crumb}>Settlements</Text>
              <Text aria-hidden style={styles.crumb}>/</Text>
              <Text style={[styles.crumb, styles.crumbOn]}>{r.ref}</Text>
              <Pressable style={styles.close} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10}>
                <Icon name="close" size={26} color={NAVY} />
              </Pressable>
            </View>
            <Text style={styles.title} accessibilityRole="header">
              {title}
            </Text>
            {recording && pending.length > 1 ? (
              <View style={styles.picker}>
                {pending.map((p) => (
                  <Pressable key={p.ref} style={[styles.pick, p.ref === r.ref && styles.pickOn]} onPress={() => setPicked(p)} accessibilityRole="radio" accessibilityState={{ selected: p.ref === r.ref }}>
                    <ProviderMark provider={p.provider} size={24} />
                    <Text style={[styles.pickText, p.ref === r.ref && styles.pickTextOn]}>{p.ref}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <View style={styles.who}>
              <ProviderMark provider={r.provider} size={wide ? 48 : 40} />
              <View style={styles.flex}>
                <Text style={styles.whoName}>{r.provider}</Text>
                <Text style={styles.whoSub}>{`${longDay(r.day)} · ${num(r.payments)} payments`}</Text>
              </View>
              <StatusPill status={r.status} large />
            </View>
            <View style={styles.sum}>
              <Line label="Bank account" value={r.bankAccount} />
              <Line label="Expected deposit" value={ugx(r.expected)} />
              <Line label="Matched deposit" value={r.matched === null ? 'Not matched yet' : ugx(r.matched)} />
              {r.difference !== null ? (
                <View style={styles.sumTotal}>
                  <Line label={r.difference === 0 ? 'Difference' : review.kind} value={ugx(Math.abs(r.difference))} strong color={diffColor(r.difference)} />
                </View>
              ) : null}
            </View>
            {reviewing ? (
              <ReviewForm r={r} choice={choice} setChoice={setChoice} note={note} setNote={setNote} />
            ) : recording ? (
              <RecordForm r={r} amount={amount} setAmount={setAmount} />
            ) : (
              <Outcome r={r} />
            )}
            {error ? (
              <Text style={styles.error} accessibilityLiveRegion="polite">
                {error}
              </Text>
            ) : null}
          </ScrollView>
          <View style={styles.foot}>
            <Pressable style={styles.cancel} onPress={onClose} accessibilityRole="button">
              <Text style={styles.cancelText}>{reviewing || recording ? 'Cancel' : 'Close'}</Text>
            </Pressable>
            {reviewing || recording ? (
              <Pressable style={[styles.primary, busy && styles.busy]} onPress={() => void submit()} disabled={busy} accessibilityRole="button" accessibilityState={{ busy }}>
                <Text style={styles.primaryText}>{busy ? 'Saving…' : action}</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}

function Line({ label, value, strong = false, color }: { label: string; value: string; strong?: boolean; color?: string }) {
  return (
    <View style={styles.line}>
      <Text style={[styles.lineLabel, strong && styles.lineStrong]}>{label}</Text>
      <Text style={[styles.lineValue, strong && styles.lineStrong, strong && styles.lineBig, color ? { color } : null]}>{value}</Text>
    </View>
  );
}

function Radio({ label, on, onPress, off = false }: { label: string; on: boolean; onPress: () => void; off?: boolean }) {
  return (
    <Pressable style={[styles.radio, off && styles.busy]} onPress={onPress} disabled={off} accessibilityRole="radio" accessibilityState={{ selected: on, disabled: off }}>
      <View style={[styles.ring, on && styles.ringOn]}>{on ? <View style={styles.ringDot} /> : null}</View>
      <Text style={styles.radioText}>{label}</Text>
    </Pressable>
  );
}

function Impact({ account, amount, body }: { account?: string; amount?: number; body?: string }) {
  return (
    <View style={styles.impact}>
      <Icon name="receipt" size={26} color={Maple.blue} />
      <View style={[styles.flex, styles.impactBody]}>
        <Text style={styles.impactTitle}>Ledger impact</Text>
        {account ? (
          <View style={styles.line}>
            <Text style={[styles.lineLabel, styles.flex]}>{account}</Text>
            <Text style={[styles.lineValue, styles.lineStrong]}>{ugx(amount ?? 0)}</Text>
          </View>
        ) : null}
        {body ? <Text style={styles.impactNote}>{body}</Text> : null}
      </View>
    </View>
  );
}

function ReviewForm({ r, choice, setChoice, note, setNote }: { r: SettlementRow; choice: Choice; setChoice: (c: Choice) => void; note: string; setNote: (s: string) => void }) {
  const review = toReview(r);
  const escalating = choice === 'escalate';
  return (
    <>
      <Text style={styles.section} accessibilityRole="header">
        Resolution
      </Text>
      <View style={styles.radios} accessibilityRole="radiogroup">
        <Radio label={review.option} on={!escalating} onPress={() => setChoice('resolve')} />
        <Radio label={r.escalated ? 'Escalated to provider' : 'Escalate to provider'} on={escalating} onPress={() => setChoice('escalate')} off={r.escalated} />
      </View>
      {r.escalated && r.escalationNote ? <Text style={styles.impactNote}>{`Sent to ${r.provider}: “${r.escalationNote}”`}</Text> : null}
      <Text style={styles.label}>{escalating ? 'What to ask the provider' : 'Explanation'}</Text>
      <TextInput
        value={note}
        onChangeText={setNote}
        multiline
        maxLength={MAX_NOTE}
        style={styles.note}
        placeholder={escalating ? `Ask ${r.provider} about the difference on ${r.ref}.` : `${r.provider} confirmed an additional processing fee for this batch.`}
        placeholderTextColor={MUTED}
        accessibilityLabel={escalating ? 'What to ask the provider' : 'Explanation'}
      />
      {escalating ? (
        <Impact body="Nothing is posted until the difference is resolved; the batch stays an exception." />
      ) : (
        <Impact account={review.account} amount={review.amount} body={review.kind === 'Excess' ? 'The excess stays in 2190 until it is explained.' : undefined} />
      )}
      <View style={styles.info}>
        <Icon name="info" size={22} color={BODY} />
        <Text style={styles.infoText}>{escalating ? 'A batch can be escalated once.' : 'This batch can only be resolved once.'}</Text>
      </View>
    </>
  );
}

function RecordForm({ r, amount, setAmount }: { r: SettlementRow; amount: string; setAmount: (s: string) => void }) {
  return (
    <>
      <Text style={styles.label}>Deposit on the bank statement (UGX)</Text>
      <TextInput value={amount} onChangeText={setAmount} keyboardType="number-pad" style={styles.input} placeholder={num(r.expected)} placeholderTextColor={MUTED} accessibilityLabel="Deposit on the bank statement (UGX)" />
      <Impact
        body={`${r.bankAccount.split(' · ')[0]} Bank is debited with the deposit; the batch's ${num(r.expected)} leaves clearing, and anything above it waits in 2190 Unidentified Receipts.`}
      />
      <View style={styles.info}>
        <Icon name="info" size={22} color={BODY} />
        <Text style={styles.infoText}>A batch is matched to one deposit, once.</Text>
      </View>
    </>
  );
}

function Outcome({ r }: { r: SettlementRow }) {
  return (
    <View style={styles.outcome}>
      {r.resolved && r.note ? <Text style={styles.impactNote}>{`Resolved: “${r.note}”`}</Text> : null}
      {r.escalationNote ? <Text style={styles.impactNote}>{`Escalated to ${r.provider}: “${r.escalationNote}”`}</Text> : null}
      {!r.resolved && !r.escalationNote ? <Text style={styles.impactNote}>The bank deposit matches what the batch expected.</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  scrim: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16, backgroundColor: Maple.overlay },
  panel: { width: '100%', maxWidth: 480, maxHeight: '80%', borderRadius: 16, overflow: 'hidden', backgroundColor: WHITE },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { padding: 16, gap: 12 },
  crumbs: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  crumb: { fontSize: 14, color: BODY },
  crumbOn: { color: NAVY, fontWeight: '700' },
  close: { marginLeft: 'auto' },
  title: { fontSize: 20, fontWeight: '800', color: NAVY, letterSpacing: -0.4 },
  picker: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 38, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: LINE },
  pickOn: { borderColor: Maple.blue, backgroundColor: Maple.blueSoft },
  pickText: { fontSize: 14, fontWeight: '600', color: NAVY },
  pickTextOn: { color: Maple.blue },
  who: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  whoName: { fontSize: 16, fontWeight: '800', color: NAVY },
  whoSub: { marginTop: 2, fontSize: 14, color: BODY },
  sum: { gap: 8, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: LINE, backgroundColor: Maple.subtle },
  sumTotal: { marginTop: 4, paddingTop: 10, borderTopWidth: 1, borderColor: LINE },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  lineLabel: { fontSize: 14, color: NAVY },
  lineValue: { fontSize: 14, color: NAVY, fontVariant: ['tabular-nums'] },
  lineStrong: { fontWeight: '800' },
  lineBig: { fontSize: 16 },
  section: { fontSize: 16, fontWeight: '800', color: NAVY },
  radios: { flexDirection: 'row', flexWrap: 'wrap', gap: 28 },
  radio: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  ring: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: Maple.borderStrong, alignItems: 'center', justifyContent: 'center' },
  ringOn: { borderColor: Maple.blue },
  ringDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: Maple.blue },
  radioText: { fontSize: 14, color: NAVY },
  label: { fontSize: 14, fontWeight: '600', color: NAVY, marginBottom: -6 },
  note: { minHeight: 80, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: LINE, fontSize: 14, color: NAVY, textAlignVertical: 'top' },
  input: { height: 44, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: LINE, fontSize: 14, color: NAVY },
  impact: { flexDirection: 'row', gap: 12, padding: 14, borderRadius: 14, backgroundColor: Maple.blueSoft },
  impactBody: { gap: 8 },
  impactTitle: { fontSize: 14, fontWeight: '800', color: NAVY },
  impactNote: { fontSize: 14, lineHeight: 20, color: BODY },
  info: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  infoText: { fontSize: 14, color: BODY },
  outcome: { gap: 8 },
  error: { fontSize: 14, color: Maple.errorText },
  foot: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, padding: 16, borderTopWidth: 1, borderColor: LINE },
  cancel: { height: 44, paddingHorizontal: 20, borderRadius: 12, borderWidth: 1, borderColor: Maple.borderStrong, alignItems: 'center', justifyContent: 'center' },
  cancelText: { fontSize: 14, fontWeight: '700', color: NAVY },
  primary: { height: 44, paddingHorizontal: 20, borderRadius: 12, backgroundColor: Maple.blue, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontSize: 14, fontWeight: '700', color: WHITE },
  busy: { opacity: 0.55 },
});
