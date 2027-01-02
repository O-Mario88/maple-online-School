import { Image } from '@/components/picture';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Modal } from '@/components/ui/Modal';
import { type Cycle, CYCLES, mobileMoneyNumber, nationalNumber, type Network, planPrice, receiptText, validMobileMoney } from '@/lib/billing';
import { formatMoney } from '@/lib/finance/fees';

import type { BillingState, PayFor, Plan } from './useBilling';
import { Maple } from '@/constants/maple';
import { Overlay } from '@/constants/palette';

const NAVY = Maple.navy;
const BODY = Maple.body;
const BLUE = Maple.blue;
const ugx = (n: number) => formatMoney(n, 'UGX');

type WebDoc = { createElement: (t: 'a') => { href: string; download: string; click: () => void } };
type WebUrl = { createObjectURL: (b: unknown) => string; revokeObjectURL: (u: string) => void };
type BlobCtor = new (parts: string[], opts: { type: string }) => unknown;

/** Saves a receipt: a text file on the web, the share sheet on phones. */
export function downloadReceipt(text: string, name: string) {
  const g = globalThis as unknown as { document?: WebDoc; URL?: WebUrl; Blob?: BlobCtor };
  if (Platform.OS === 'web' && g.document && g.URL && g.Blob) {
    const url = g.URL.createObjectURL(new g.Blob([text], { type: 'text/plain' }));
    const a = g.document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    g.URL.revokeObjectURL(url);
    return;
  }
  Share.share({ message: text, title: name }).catch(() => undefined);
}

function Frame({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.scrim}>
        <View style={styles.dialog}>
          <View style={styles.head}>
            <Text style={styles.title}>{title}</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={8}>
              <Icon name="close" size={18} color={NAVY} />
            </Pressable>
          </View>
          <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>{children}</ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const WALLETS = { mtn: { label: 'MTN Mobile Money', pin: 'MTN MoMo' }, airtel: { label: 'Airtel Money', pin: 'Airtel Money' } } as const;

/**
 * Who pays: any MTN or Airtel number, typed here (Edwin, 2 January 2027). It starts with the saved number, which whoever is
 * paying may change for this payment; a saved card can pay instead.
 */
function PayDialog({ s, what }: { s: BillingState; what: PayFor }) {
  const p = s.priceOf(what);
  const first = s.methods.find((m) => m.primary) ?? s.methods[0];
  const saved = s.methods.filter((m) => m.kind !== 'card');
  const cards = s.methods.filter((m) => m.kind === 'card');
  const [phone, setPhone] = useState(saved.length > 0 ? nationalNumber((saved.find((m) => m.primary) ?? saved[0]).sub) : '');
  const [card, setCard] = useState(first?.kind === 'card' ? first.id : null);
  const [problem, setProblem] = useState<string | null>(null);
  const typed = mobileMoneyNumber(phone);
  const paysBy = cards.find((m) => m.id === card);
  const type = (text: string) => {
    setPhone(text);
    setCard(null);
    setProblem(null);
  };
  const pay = () => {
    if (paysBy) return s.pay(what, paysBy);
    if (!typed) return setProblem(phone.trim() ? 'Enter an MTN or Airtel number, e.g. 0772 123 456.' : 'Type the phone number that pays.');
    s.pay(what, { id: '', kind: typed.network, label: WALLETS[typed.network].label, sub: typed.number, logo: s.hub.logos[typed.network], primary: false });
  };
  return (
    <Frame title="Confirm Payment" onClose={s.close}>
      <View style={styles.summary}>
        <Image decorative source={p.icon} style={styles.sumIcon} contentFit="contain" />
        <Text style={styles.sumTitle}>{p.title}</Text>
        <Text style={styles.sumAmount}>{ugx(p.amount)}</Text>
      </View>
      {what.type === 'plan' && s.current.standing === 'trial' ? <Text style={styles.note}>{`Your free days are kept: the time you pay for starts on ${s.current.renews}.`}</Text> : null}
      <Text style={styles.label}>Phone number that pays</Text>
      <View>
        <TextInput
          style={[styles.number, !paysBy && typed ? styles.optionOn : null]}
          value={phone}
          onChangeText={type}
          placeholder="0772 123 456"
          placeholderTextColor={Maple.muted}
          keyboardType="phone-pad"
          editable={!s.paying}
          accessibilityLabel="Phone number that pays"
        />
        {typed ? (
          <View style={styles.network} pointerEvents="none">
            <Image source={s.hub.logos[typed.network]} style={styles.logo} contentFit="contain" accessibilityLabel={WALLETS[typed.network].label} />
          </View>
        ) : null}
      </View>
      <Text style={styles.note}>Any MTN or Airtel number can pay: yours, a parent’s or a friend’s.</Text>
      {problem ? (
        <Text style={styles.error} role="alert">
          {problem}
        </Text>
      ) : null}
      {saved.length > 1 ? (
        <View style={styles.picks}>
          {saved.map((m) => (
            <Pressable key={m.id} style={styles.pick} onPress={() => type(nationalNumber(m.sub))} disabled={s.paying} accessibilityRole="button" accessibilityLabel={`Use ${m.label}, ${m.sub}`}>
              <Text style={styles.pickText}>{nationalNumber(m.sub)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {cards.length > 0 ? <Text style={styles.label}>Or pay by card</Text> : null}
      {cards.map((x) => {
        const on = x.id === card;
        return (
          <Pressable
            key={x.id}
            style={[styles.option, on && styles.optionOn]}
            onPress={() => {
              setCard(x.id);
              setProblem(null);
            }}
            disabled={s.paying}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}>
            <Image decorative source={x.logo} style={styles.logo} contentFit="contain" />
            <View style={styles.flex}>
              <Text style={styles.optTitle}>{x.label}</Text>
              <Text style={styles.optSub}>{x.sub}</Text>
            </View>
            <View style={[styles.radio, on && styles.radioOn]} />
          </Pressable>
        );
      })}
      {paysBy ? <Text style={styles.note}>{`${paysBy.label} will be charged.`}</Text> : null}
      {!paysBy && typed ? <Text style={styles.note}>{`We'll send a prompt to ${typed.number}. It is approved there with the ${WALLETS[typed.network].pin} PIN.`}</Text> : null}
      <Pressable style={[styles.primary, s.paying && styles.busy]} onPress={pay} disabled={s.paying} accessibilityRole="button">
        <Text style={styles.primaryText}>{s.paying ? 'Waiting for confirmation…' : `Pay ${ugx(p.amount)}`}</Text>
      </Pressable>
      {s.preview ? <Text style={styles.fine}>Design preview on sample data: no real payment is made.</Text> : null}
    </Frame>
  );
}

function SwitchDialog({ s, plan, cycle }: { s: BillingState; plan: Plan['id']; cycle: Cycle }) {
  const p = s.plan(plan);
  return (
    <Frame title={`Switch to ${p.name}?`} onClose={s.close}>
      <Text style={styles.text}>{`You'll keep everything in ${s.currentPlan.name} until ${s.current.renews}. ${p.name} (${CYCLES[cycle].label}) starts then at ${ugx(planPrice(p.monthly, cycle).total)} ${CYCLES[cycle].unit}.`}</Text>
      <Text style={styles.note}>No charge today.</Text>
      <Pressable style={styles.primary} onPress={() => s.confirmSwitch(plan, cycle)} accessibilityRole="button">
        <Text style={styles.primaryText}>{`Switch on ${s.current.renews}`}</Text>
      </Pressable>
      <Pressable style={styles.secondary} onPress={s.close} accessibilityRole="button">
        <Text style={styles.secondaryText}>{`Keep ${s.currentPlan.name}`}</Text>
      </Pressable>
    </Frame>
  );
}

function ManageDialog({ s }: { s: BillingState }) {
  const last = s.purchases.find((r) => r.title.startsWith(s.currentPlan.name)) ?? s.purchases[0];
  return (
    <Frame title="Manage Plan" onClose={s.close}>
      <Text style={styles.text}>{`${s.words.title} • ${ugx(s.words.price)} ${s.words.unit}`}</Text>
      {s.current.standing === 'paid' ? (
        <Pressable style={styles.row} onPress={s.toggleRenew} accessibilityRole="switch" accessibilityState={{ checked: s.current.autoRenew }}>
          <View style={styles.flex}>
            <Text style={styles.optTitle}>Auto-renew</Text>
            <Text style={styles.optSub}>{s.current.autoRenew ? `Renews on ${s.current.renews}` : `Stops after ${s.current.renews}`}</Text>
          </View>
          <View style={[styles.switch, s.current.autoRenew && styles.switchOn]}>
            <View style={[styles.knob, s.current.autoRenew && styles.knobOn]} />
          </View>
        </Pressable>
      ) : (
        <Text style={styles.optSub}>{s.words.when}</Text>
      )}
      <Pressable style={styles.row} onPress={() => s.open({ kind: 'compare' })} accessibilityRole="button">
        <Text style={[styles.optTitle, styles.flex]}>Change plan or billing cycle</Text>
        <Icon name="chevronRight" size={14} color={BODY} />
      </Pressable>
      {last ? (
        <Pressable style={styles.row} onPress={() => s.open({ kind: 'receipt', id: last.id })} accessibilityRole="button">
          <Text style={[styles.optTitle, styles.flex]}>{`Last receipt (${last.date})`}</Text>
          <Icon name="download" size={14} color={BLUE} />
        </Pressable>
      ) : null}
    </Frame>
  );
}

const COMPARE: readonly { label: string; plans: readonly Plan['id'][] }[] = [
  { label: 'Recorded lessons', plans: ['basic', 'pro', 'premium'] },
  { label: 'Past papers', plans: ['basic', 'pro', 'premium'] },
  { label: 'Digital library & flashcards', plans: ['basic', 'pro', 'premium'] },
  { label: 'Live classes', plans: ['pro', 'premium'] },
  { label: 'Study squads', plans: ['pro', 'premium'] },
  { label: 'Progress analytics', plans: ['pro', 'premium'] },
  { label: 'Discounted tutoring', plans: ['pro', 'premium'] },
  { label: '20 tutoring credits a month', plans: ['premium'] },
  { label: 'Priority support', plans: ['premium'] },
  { label: 'Personalized study plan', plans: ['premium'] },
];

function CompareDialog({ s }: { s: BillingState }) {
  return (
    <Frame title="Compare Plans" onClose={s.close}>
      <View style={styles.tRow}>
        <Text style={[styles.tHead, styles.tLabel]}>{CYCLES[s.cycleTab].label}</Text>
        {s.hub.plans.map((p) => (
          <View key={p.id} style={styles.tCell}>
            <Text style={styles.tHead}>{p.name}</Text>
            <Text style={styles.optSub}>{ugx(planPrice(p.monthly, s.cycleTab).total)}</Text>
          </View>
        ))}
      </View>
      {COMPARE.map((f) => (
        <View key={f.label} style={styles.tRow}>
          <Text style={[styles.optSub, styles.tLabel]}>{f.label}</Text>
          {s.hub.plans.map((p) => (
            <View key={p.id} style={styles.tCell}>
              {f.plans.includes(p.id) ? <Icon name="check" size={14} color={Maple.successText} /> : <Text style={styles.dash}>—</Text>}
            </View>
          ))}
        </View>
      ))}
      <View style={styles.tRow}>
        <View style={styles.tLabel} />
        {s.hub.plans.map((p) => {
          const current = s.isCurrent(p.id, s.cycleTab);
          return (
            <View key={p.id} style={styles.tCell}>
              <Pressable style={[styles.tBtn, current && styles.tBtnOn]} disabled={current} onPress={() => s.choose(p.id, s.cycleTab)} accessibilityRole="button" accessibilityLabel={current ? `${p.name} is your plan` : `Choose ${p.name}`}>
                <Text style={[styles.tBtnText, current && styles.tBtnTextOn]}>{current ? 'Current' : 'Choose'}</Text>
              </Pressable>
            </View>
          );
        })}
      </View>
    </Frame>
  );
}

function MethodDialog({ s }: { s: BillingState }) {
  const [kind, setKind] = useState<Network | 'card'>('mtn');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const logo = (k: Network | 'card') => s.hub.logos[k];
  const add = () => {
    if (kind === 'card') return;
    const number = validMobileMoney(phone, kind);
    if (!number) {
      setError(kind === 'mtn' ? 'Enter an MTN number, e.g. 0772 123 456.' : 'Enter an Airtel number, e.g. 0701 987 654.');
      return;
    }
    if (s.methods.some((m) => m.sub === number)) {
      setError('That number is already saved.');
      return;
    }
    s.addMethod({ id: `${kind}-${number.replace(/\D/g, '')}`, kind, label: kind === 'mtn' ? 'MTN Mobile Money' : 'Airtel Money', sub: number, logo: logo(kind), primary: false });
  };
  return (
    <Frame title="Add Payment Method" onClose={s.close}>
      <View style={styles.kinds}>
        {(['mtn', 'airtel', 'card'] as const).map((k) => (
          <Pressable
            key={k}
            style={[styles.kind, kind === k && styles.optionOn]}
            onPress={() => {
              setKind(k);
              setError(null);
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: kind === k }}>
            <Image decorative source={logo(k)} style={styles.logo} contentFit="contain" />
            <Text style={styles.optSub}>{k === 'mtn' ? 'MTN MoMo' : k === 'airtel' ? 'Airtel Money' : 'Card'}</Text>
          </Pressable>
        ))}
      </View>
      {kind === 'card' ? (
        <Text style={styles.text}>For your safety, card details are entered on the secure payment page the next time you pay. Choose your card there and it will be saved here.</Text>
      ) : (
        <>
          <Text style={styles.label}>Mobile money number</Text>
          <TextInput
            style={styles.input}
            value={phone}
            onChangeText={(t) => {
              setPhone(t);
              setError(null);
            }}
            placeholder={kind === 'mtn' ? '0772 123 456' : '0701 987 654'}
            placeholderTextColor={Maple.faint}
            keyboardType="phone-pad"
            autoFocus
            accessibilityLabel="Mobile money number"
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Pressable style={styles.primary} onPress={add} accessibilityRole="button">
            <Text style={styles.primaryText}>Add Number</Text>
          </Pressable>
        </>
      )}
    </Frame>
  );
}

function ReceiptDialog({ s, id }: { s: BillingState; id: string }) {
  const r = s.purchase(id);
  if (!r) return null;
  const text = receiptText(r, s.hub.learner);
  return (
    <Frame title="Receipt" onClose={s.close}>
      <View style={styles.receipt}>
        {text.split('\n').map((line, i) => (
          <Text key={i} style={i < 2 ? styles.receiptHead : styles.receiptLine}>
            {line}
          </Text>
        ))}
      </View>
      <Pressable style={styles.primary} onPress={() => downloadReceipt(text, `maple-receipt-${r.id}.txt`)} accessibilityRole="button">
        <Text style={styles.primaryText}>Download Receipt</Text>
      </Pressable>
    </Frame>
  );
}

export function BillingDialogs({ s }: { s: BillingState }) {
  const d = s.dialog;
  if (!d) return null;
  switch (d.kind) {
    case 'pay':
      return <PayDialog s={s} what={d.what} />;
    case 'switch':
      return <SwitchDialog s={s} plan={d.plan} cycle={d.cycle} />;
    case 'manage':
      return <ManageDialog s={s} />;
    case 'compare':
      return <CompareDialog s={s} />;
    case 'method':
      return <MethodDialog s={s} />;
    case 'receipt':
      return <ReceiptDialog s={s} id={d.id} />;
  }
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrim: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20, backgroundColor: Overlay.tint080C14A50 },
  dialog: { width: '100%', maxWidth: 460, maxHeight: '90%', borderRadius: 14, backgroundColor: Maple.surface, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 16 },
  title: { fontSize: 17, fontWeight: '700', color: NAVY },
  body: { gap: 10, padding: 18 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 10, backgroundColor: Maple.blueSoft },
  sumIcon: { width: 36, height: 36 },
  sumTitle: { flex: 1, fontSize: 13.5, fontWeight: '600', color: NAVY },
  sumAmount: { fontSize: 15, fontWeight: '800', color: NAVY },
  label: { marginTop: 4, fontSize: 12, fontWeight: '600', color: NAVY },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: Maple.border },
  optionOn: { borderColor: Maple.blue, backgroundColor: Maple.blueSoft },
  logo: { width: 40, height: 34 },
  optTitle: { fontSize: 13, fontWeight: '600', color: NAVY },
  optSub: { marginTop: 2, fontSize: 11.5, color: BODY },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: Maple.borderStrong },
  radioOn: { borderWidth: 5, borderColor: Maple.blue },
  note: { fontSize: 12, lineHeight: 17, color: BODY },
  fine: { fontSize: 10.5, color: Maple.muted, textAlign: 'center' },
  text: { fontSize: 13, lineHeight: 19, color: Maple.navy },
  primary: { height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: Maple.blue },
  busy: { opacity: 0.7 },
  primaryText: { fontSize: 13.5, fontWeight: '600', color: Maple.surface },
  secondary: { height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: Maple.blueLine },
  secondaryText: { fontSize: 13.5, fontWeight: '600', color: BLUE },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Maple.border },
  switch: { width: 38, height: 22, justifyContent: 'center', paddingHorizontal: 2, borderRadius: 11, backgroundColor: Maple.blueLine },
  switchOn: { backgroundColor: Maple.blue },
  knob: { width: 18, height: 18, borderRadius: 9, backgroundColor: Maple.surface },
  knobOn: { alignSelf: 'flex-end' },
  tRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: Maple.border },
  tLabel: { flex: 1.4 },
  tCell: { flex: 1, alignItems: 'center' },
  tHead: { fontSize: 11.5, fontWeight: '700', color: NAVY, textAlign: 'center' },
  dash: { fontSize: 12, color: Maple.borderStrong },
  tBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6, borderWidth: 1, borderColor: Maple.blue },
  tBtnOn: { borderColor: Maple.blue, backgroundColor: Maple.blue },
  tBtnText: { fontSize: 11.5, fontWeight: '600', color: BLUE },
  tBtnTextOn: { color: Maple.surface },
  kinds: { flexDirection: 'row', gap: 8 },
  kind: { flex: 1, alignItems: 'center', gap: 4, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: Maple.border },
  input: { height: 44, paddingVertical: 0, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: Maple.blueLine, fontSize: 15, color: NAVY },
  number: { height: 48, paddingLeft: 12, paddingRight: 64, paddingVertical: 0, borderRadius: 10, borderWidth: 1, borderColor: Maple.blueLine, fontSize: 16, color: NAVY },
  network: { position: 'absolute', right: 12, top: 0, bottom: 0, justifyContent: 'center' },
  picks: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pick: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: Maple.border },
  pickText: { fontSize: 13, fontWeight: '600', color: BLUE },
  error: { fontSize: 12, color: Maple.error },
  receipt: { gap: 4, padding: 14, borderRadius: 10, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.blueSoft },
  receiptHead: { fontSize: 13, fontWeight: '700', color: NAVY },
  receiptLine: { fontSize: 12.5, color: Maple.navy },
});
