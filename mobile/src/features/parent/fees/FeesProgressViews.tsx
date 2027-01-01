/**
 * The parent's Fees & learning progress page (Edwin, 18 Dec 2026): the term's balance and invoice beside what the
 * child did with the term, and a way to encourage them. The design build draws it with the sample; the real page
 * passes the child's records and the actions that call the API (LiveFeesProgress).
 */
import { useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Modal } from '@/components/ui/Modal';
import { ChildCards, ParentDesk } from '@/features/portal/PortalFrame';
import { Btn, Card, IconTile } from '@/features/portal/PortalParts';
import type { FeePayment, ParentFeesData, ParentFeesPortalData } from '@/features/portal/portalTypes';
import type { Tone } from '@/features/portal/tokens';
import { BLUE, BODY, CANVAS, LINE, NAVY, PAGE_TITLE_TYPE, PAGE_TITLE_TYPE_PHONE, PHONE_INSET, SELECT, WHITE } from '@/features/portal/tokens';
import { Maple } from '@/constants/maple';
import { Overlay, Palette } from '@/constants/palette';
import type { IconName } from '@/lib/icons';
import { PAGE_TITLE } from '@/lib/fonts/type';

import { dueLabel, firstName, money, outstanding, paidShare, progressLine } from './fees-words';
import { ReportCard } from './MonthlyReport';

const PHOTO = require('@/assets/images/fees-progress.jpg') as number;

/** What the real page does when a control is pressed; the design build leaves them out. */
export interface FeesProgressLive {
  onTerm?: (term: string) => void;
  onStatement?: () => void;
  onPay?: () => void;
  onInvoice?: () => void;
  onEncourage?: () => void;
  onProgress?: () => void;
  onReceipt?: (p: FeePayment) => void;
  onReceipts?: () => void;
  /** A line under the heading after an action (sent, saved, or what went wrong). */
  notice?: string;
}

const none = () => undefined;

function TermPicker({ term, terms, onSelect, phone }: { term: string; terms: readonly string[]; onSelect?: (t: string) => void; phone?: boolean }) {
  const [open, setOpen] = useState(false);
  const choose = (t: string) => {
    setOpen(false);
    if (onSelect && t !== term) onSelect(t);
  };
  return (
    <>
      <Pressable style={[styles.term, phone && styles.termPhone]} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`Term: ${term}`}>
        <Text style={styles.termText}>{term}</Text>
        <Icon name="chevronDown" size={18} color={NAVY} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <View style={styles.menu}>
            <Text style={styles.menuTitle}>Choose a term</Text>
            {terms.map((t) => (
              <Pressable key={t} style={[styles.menuRow, t === term && styles.menuRowOn]} onPress={() => choose(t)} accessibilityRole="radio" accessibilityState={{ selected: t === term }}>
                <Text style={[styles.menuText, t === term && styles.menuTextOn]}>{t}</Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

function BalanceCard({ f, live, phone }: { f: ParentFeesData; live?: FeesProgressLive; phone?: boolean }) {
  const owed = outstanding(f);
  const share = paidShare(f);
  const label = dueLabel(f);
  return (
    <View style={[styles.balance, phone && styles.balancePhone]}>
      <Text style={styles.balanceLabel}>Outstanding balance</Text>
      <View style={styles.balanceRow}>
        <Text style={[styles.balanceAmount, phone && styles.balanceAmountPhone]}>{money(owed, f.currency)}</Text>
        {label ? (
          <View style={[styles.duePill, owed === 0 && styles.duePillPaid]}>
            <Text style={[styles.dueText, owed === 0 && styles.dueTextPaid]}>{label}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.paidRow}>
        <Text style={styles.paidText}>{money(f.invoice.paid, f.currency)} paid</Text>
        <Text style={styles.paidText}>{money(f.invoice.total, f.currency)} total</Text>
      </View>
      <View style={styles.track} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: share }} accessibilityLabel="Share of the term's fees paid">
        <View style={[styles.fill, { width: `${share}%` }]}>
          {share >= 12 ? <Text style={styles.fillText}>{share}%</Text> : null}
        </View>
      </View>
      <View style={styles.balanceActions}>
        {owed > 0 ? <Btn label="Pay fees" icon="wallet" kind="outline" onPress={live?.onPay ?? none} height={phone ? 48 : 54} style={styles.payBtn} textStyle={styles.payBtnText} /> : null}
        {f.invoice.number ? (
          <Pressable style={styles.invoiceLink} onPress={live?.onInvoice ?? none} accessibilityRole="link" accessibilityLabel={`View invoice ${f.invoice.number}`}>
            <Text style={styles.invoiceText}>View invoice</Text>
            <Icon name="arrowRight" size={18} color={WHITE} />
          </Pressable>
        ) : (
          <Text style={styles.paidText}>The school hasn’t billed {f.term} yet.</Text>
        )}
      </View>
    </View>
  );
}

function ProgressCard({ f, live, phone }: { f: ParentFeesData; live?: FeesProgressLive; phone?: boolean }) {
  const name = firstName(f.learner);
  return (
    <View style={[styles.progress, phone && styles.progressPhone]}>
      {phone ? <Image source={PHOTO} style={styles.photoPhone} contentFit="cover" decorative /> : null}
      <View style={[styles.progressText, phone && styles.progressTextPhone]}>
        <Text style={[styles.progressTitle, phone && styles.progressTitlePhone]} accessibilityRole="header">
          {name}’s progress
        </Text>
        <Text style={[styles.progressLine, phone && styles.progressLinePhone]}>{progressLine(f)}</Text>
        {f.prompt ? <Text style={styles.prompt}>{f.prompt}</Text> : null}
        <Btn label="Send encouragement" icon="heart" onPress={live?.onEncourage ?? none} height={phone ? 48 : 54} style={styles.encourage} textStyle={styles.encourageText} />
      </View>
      {phone ? null : (
        <View style={styles.photoWrap} pointerEvents="none">
          <Image source={PHOTO} style={styles.photo} contentFit="cover" decorative />
          <LinearGradient colors={[Maple.blueSoft, Overlay.tintEEF2F7A0]} start={{ x: 0, y: 0.5 }} end={{ x: 0.3, y: 0.5 }} style={StyleSheet.absoluteFill} />
        </View>
      )}
    </View>
  );
}

interface Tile {
  icon: IconName;
  tone: Tone;
  value: string;
  label: string;
}

function tilesOf(f: ParentFeesData): Tile[] {
  const l = f.learning;
  return [
    { icon: 'screen', tone: 'orange', value: `${l.liveAttended}/${l.liveHeld}`, label: 'Live classes attended' },
    { icon: 'target', tone: 'green', value: String(l.skills), label: 'Skills mastered' },
    { icon: 'check', tone: 'blue', value: `${l.passed}/${l.marked}`, label: 'Assignments passed' },
    { icon: 'book', tone: 'purple', value: String(l.books), label: 'Books read' },
  ];
}

function SectionLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable style={styles.sectionLink} onPress={onPress} accessibilityRole="link" hitSlop={8}>
      <Text style={styles.sectionLinkText}>{label}</Text>
      <Icon name="arrowRight" size={18} color={BLUE} />
    </Pressable>
  );
}

function LearningCard({ f, live, phone }: { f: ParentFeesData; live?: FeesProgressLive; phone?: boolean }) {
  const tiles = tilesOf(f);
  return (
    <Card style={[styles.learning, phone && styles.cardPhone]}>
      <View style={styles.cardHead}>
        <Text style={[styles.cardTitle, phone && styles.cardTitlePhone]} accessibilityRole="header">
          Learning this term
        </Text>
        <SectionLink label="View progress" onPress={live?.onProgress ?? none} />
      </View>
      <View style={[styles.tiles, phone && styles.tilesPhone]}>
        {tiles.map((t, i) => (
          <View key={t.label} style={[styles.tile, phone ? styles.tilePhone : i > 0 && styles.tileDivided]}>
            <IconTile icon={t.icon} tone={t.tone} size={phone ? 48 : 60} radius={14} />
            <View style={styles.tileText}>
              <Text style={[styles.tileValue, phone && styles.tileValuePhone]}>{t.value}</Text>
              <Text style={[styles.tileLabel, phone && styles.tileLabelPhone]}>{t.label}</Text>
            </View>
          </View>
        ))}
      </View>
    </Card>
  );
}

function BreakdownCard({ f, phone }: { f: ParentFeesData; phone?: boolean }) {
  return (
    <Card style={[styles.half, phone && styles.cardPhone]}>
      <View style={styles.cardHead}>
        <Text style={[styles.cardTitle, phone && styles.cardTitlePhone]} accessibilityRole="header">
          Fee breakdown
        </Text>
        <Text style={styles.invoiceNo}>{f.invoice.number}</Text>
      </View>
      <View>
        {f.invoice.lines.length === 0 ? <Text style={styles.empty}>No invoice for this term yet.</Text> : null}
        {f.invoice.lines.map((l) => (
          <View key={l.label} style={styles.feeRow}>
            <Text style={styles.feeLabel}>{l.label}</Text>
            <Text style={styles.feeAmount}>{money(l.amount, f.currency)}</Text>
          </View>
        ))}
        <View style={styles.totalRow}>
          <Text style={styles.totalLabel}>Total</Text>
          <Text style={styles.totalAmount}>{money(f.invoice.total, f.currency)}</Text>
        </View>
      </View>
    </Card>
  );
}

/** The payments the card lists until View all is pressed. */
const PAYMENTS_SHOWN = 3;

function PaymentsCard({ f, live, phone }: { f: ParentFeesData; live?: FeesProgressLive; phone?: boolean }) {
  const [all, setAll] = useState(false);
  const shown = all ? f.payments : f.payments.slice(0, PAYMENTS_SHOWN);
  return (
    <Card style={[styles.half, phone && styles.cardPhone]}>
      <View style={styles.cardHead}>
        <Text style={[styles.cardTitle, phone && styles.cardTitlePhone]} accessibilityRole="header">
          Payment history
        </Text>
        <SectionLink label={all ? 'Show fewer' : 'View all'} onPress={() => setAll(!all)} />
      </View>
      <View>
        {f.payments.length === 0 ? <Text style={styles.empty}>No payments yet this term.</Text> : null}
        {shown.map((p) => (
          <View key={`${p.date}-${p.amount}-${p.id ?? ''}`} style={[styles.payRow, phone && styles.payRowPhone]}>
            {phone ? null : (
              <View style={styles.payTick}>
                <Icon name="check" size={18} color={Maple.success} />
              </View>
            )}
            <View style={styles.payText}>
              <Text style={styles.payDate}>{p.date}</Text>
              <Text style={styles.payMethod}>{p.method}</Text>
            </View>
            <Text style={[styles.payAmount, phone && styles.payAmountPhone]}>{money(p.amount, f.currency)}</Text>
            <Pressable onPress={() => live?.onReceipt?.(p)} accessibilityRole="button" accessibilityLabel={`Download the receipt for ${p.date}`} hitSlop={10}>
              <Icon name="download" size={22} color={BLUE} />
            </Pressable>
          </View>
        ))}
      </View>
      <Pressable style={styles.receipts} onPress={live?.onReceipts ?? none} accessibilityRole="button">
        <Icon name="download" size={20} color={BLUE} />
        <Text style={styles.receiptsText}>Download receipts</Text>
      </Pressable>
    </Card>
  );
}

function Heading({ f, live, phone }: { f: ParentFeesData; live?: FeesProgressLive; phone?: boolean }) {
  return (
    <View style={[styles.head, phone && styles.headPhone]}>
      <View style={styles.headText}>
        {phone ? null : (
          <Text style={styles.title} {...PAGE_TITLE}>
            Fees & learning progress
          </Text>
        )}
        <Text style={[styles.who, phone && styles.whoPhone]}>
          {f.learner}
          <Text style={styles.slash}>{'  /  '}</Text>
          {f.level}
        </Text>
      </View>
      <View style={styles.headActions}>
        <TermPicker term={f.term} terms={f.terms} onSelect={live?.onTerm} phone={phone} />
        <Btn label="Statement" icon="download" kind="outline" onPress={live?.onStatement ?? none} height={phone ? 44 : 52} style={styles.statement} textStyle={styles.statementText} />
      </View>
    </View>
  );
}

/** The page on a desktop, in the parent frame. */
export function FeesProgressDesk({ p, live }: { p: ParentFeesPortalData; live?: FeesProgressLive }) {
  const f = p.fees;
  return (
    <ParentDesk list={p.children} me={p.me} search="Search classes, messages, or resources" active="Fees">
      <Heading f={f} live={live} />
      {live?.notice ? <Text style={styles.notice}>{live.notice}</Text> : null}
      <View style={styles.row}>
        <BalanceCard f={f} live={live} />
        <ProgressCard f={f} live={live} />
      </View>
      <LearningCard f={f} live={live} />
      <View style={styles.row}>
        <BreakdownCard f={f} />
        <PaymentsCard f={f} live={live} />
      </View>
      <ReportCard report={f.report} child={firstName(f.learner)} />
    </ParentDesk>
  );
}

/** The page on a phone: the same cards, one above the other. */
export function FeesProgressPhone({ p, live }: { p: ParentFeesPortalData; live?: FeesProgressLive }) {
  const f = p.fees;
  return (
    <View style={styles.phoneRoot}>
      <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={styles.phoneScroll}>
        <Text style={styles.phoneTitle} {...PAGE_TITLE}>
          Fees & learning progress
        </Text>
        <ChildCards list={p.children} />
        <View style={styles.phoneBody}>
          <Heading f={f} live={live} phone />
          {live?.notice ? <Text style={styles.notice}>{live.notice}</Text> : null}
          <BalanceCard f={f} live={live} phone />
          <ProgressCard f={f} live={live} phone />
          <LearningCard f={f} live={live} phone />
          <BreakdownCard f={f} phone />
          <PaymentsCard f={f} live={live} phone />
          <ReportCard report={f.report} child={firstName(f.learner)} phone />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 20, marginBottom: 26 },
  headPhone: { flexDirection: 'column', alignItems: 'stretch', gap: 14, marginBottom: 0 },
  headText: { flex: 1, minWidth: 0, gap: 6 },
  title: PAGE_TITLE_TYPE,
  who: { fontSize: 19, color: BODY },
  whoPhone: { fontSize: 16 },
  slash: { color: BODY },
  headActions: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  term: {
    minWidth: 190,
    height: 52,
    paddingHorizontal: 22,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: WHITE,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  termText: { fontSize: 17, fontWeight: '600', color: NAVY },
  termPhone: { flex: 1, minWidth: 0, height: 44, paddingHorizontal: 16 },
  statement: { paddingHorizontal: 22, borderWidth: 1.5 },
  statementText: { fontSize: 17 },
  notice: { marginBottom: 18, fontSize: 15, color: BODY },
  backdrop: { flex: 1, backgroundColor: Maple.overlay, alignItems: 'center', justifyContent: 'center', padding: 24 },
  menu: { width: 320, borderRadius: 14, backgroundColor: WHITE, padding: 16, gap: 6 },
  menuTitle: { fontSize: 17, fontWeight: '700', color: NAVY, marginBottom: 6 },
  menuRow: { paddingVertical: 12, paddingHorizontal: 12, borderRadius: 10 },
  menuRowOn: { backgroundColor: SELECT },
  menuText: { fontSize: 16, color: NAVY },
  menuTextOn: { fontWeight: '700', color: BLUE },
  row: { flexDirection: 'row', alignItems: 'stretch', gap: 26, marginBottom: 26 },
  balance: { flex: 1, flexBasis: 0, minWidth: 0, borderRadius: 18, backgroundColor: Maple.navy, paddingHorizontal: 30, paddingVertical: 30, gap: 16 },
  balancePhone: { flex: 0, flexBasis: 'auto', paddingHorizontal: 22, paddingVertical: 24, gap: 14 },
  balanceLabel: { fontSize: 21, fontWeight: '700', color: WHITE },
  balanceRow: { alignItems: 'flex-start', gap: 14 },
  balanceAmount: { fontSize: 46, fontWeight: '800', color: WHITE, letterSpacing: -1.2 },
  balanceAmountPhone: { fontSize: 36 },
  duePill: { borderRadius: 10, backgroundColor: Maple.warningSoft, paddingHorizontal: 14, paddingVertical: 7 },
  duePillPaid: { backgroundColor: Maple.successSoft },
  dueText: { fontSize: 16, fontWeight: '600', color: Maple.warningText },
  dueTextPaid: { color: Maple.successText },
  paidRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  paidText: { fontSize: 16, color: WHITE },
  track: { height: 32, borderRadius: 16, backgroundColor: Overlay.whiteA16, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 16, backgroundColor: Palette.green200, alignItems: 'flex-end', justifyContent: 'center', paddingHorizontal: 12 },
  fillText: { fontSize: 15, fontWeight: '700', color: NAVY },
  balanceActions: { flexDirection: 'row', alignItems: 'center', gap: 28, marginTop: 10, flexWrap: 'wrap' },
  payBtn: { minWidth: 200, borderWidth: 0, backgroundColor: WHITE },
  payBtnText: { fontSize: 19, fontWeight: '700' },
  invoiceLink: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  invoiceText: { fontSize: 17, fontWeight: '600', color: WHITE },
  progress: { flex: 1.31, flexBasis: 0, minWidth: 0, minHeight: 300, borderRadius: 18, backgroundColor: Maple.blueSoft, flexDirection: 'row', overflow: 'hidden', borderWidth: 1, borderColor: LINE },
  progressPhone: { flex: 0, flexBasis: 'auto', minHeight: 0, flexDirection: 'column' },
  progressText: { width: '56%', paddingLeft: 36, paddingVertical: 30, gap: 14, justifyContent: 'center', zIndex: 1 },
  progressTextPhone: { width: '100%', paddingHorizontal: 22, paddingVertical: 22, gap: 10 },
  progressTitle: { fontSize: 30, fontWeight: '800', color: NAVY, letterSpacing: -0.6 },
  progressTitlePhone: { fontSize: 24 },
  progressLine: { fontSize: 22, fontWeight: '700', color: NAVY, lineHeight: 30 },
  progressLinePhone: { fontSize: 18, lineHeight: 25 },
  prompt: { fontSize: 16, color: BODY, lineHeight: 23 },
  encourage: { alignSelf: 'flex-start', paddingHorizontal: 26, marginTop: 6 },
  encourageText: { fontSize: 18 },
  photoWrap: { position: 'absolute', top: 0, right: 0, bottom: 0, width: '60%' },
  photo: { width: '100%', height: '100%' },
  photoPhone: { width: '100%', height: 200 },
  learning: { marginBottom: 26, paddingHorizontal: 30, paddingVertical: 26, gap: 22 },
  cardPhone: { flex: 0, flexBasis: 'auto', marginBottom: 0, paddingHorizontal: 18, paddingVertical: 20 },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  cardTitle: { fontSize: 26, fontWeight: '800', color: NAVY, letterSpacing: -0.4 },
  cardTitlePhone: { fontSize: 20 },
  sectionLink: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sectionLinkText: { fontSize: 17, fontWeight: '600', color: BLUE },
  tiles: { flexDirection: 'row' },
  tilesPhone: { flexWrap: 'wrap', rowGap: 18 },
  tile: { flex: 1, flexBasis: 0, flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 6 },
  tilePhone: { flex: 0, flexBasis: 'auto', width: '50%', gap: 12, paddingHorizontal: 0 },
  tileDivided: { borderLeftWidth: 1, borderLeftColor: LINE, paddingLeft: 24 },
  tileText: { flex: 1, minWidth: 0 },
  tileValue: { fontSize: 36, fontWeight: '800', color: NAVY, letterSpacing: -0.6 },
  tileValuePhone: { fontSize: 24 },
  tileLabel: { fontSize: 15.5, color: BODY },
  tileLabelPhone: { fontSize: 13.5 },
  half: { flex: 1, flexBasis: 0, minWidth: 0, paddingHorizontal: 30, paddingVertical: 26, gap: 16 },
  invoiceNo: { fontSize: 16, color: BODY },
  feeRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 15, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: LINE },
  feeLabel: { fontSize: 17, color: NAVY },
  feeAmount: { fontSize: 17, color: NAVY },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10, paddingVertical: 15, paddingHorizontal: 18, borderRadius: 10, backgroundColor: SELECT },
  totalLabel: { fontSize: 20, fontWeight: '800', color: NAVY },
  totalAmount: { fontSize: 20, fontWeight: '800', color: NAVY },
  empty: { fontSize: 15, color: BODY, paddingVertical: 12 },
  payRow: { flexDirection: 'row', alignItems: 'center', gap: 18, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: LINE },
  payRowPhone: { gap: 12 },
  payTick: { width: 38, height: 38, borderRadius: 19, backgroundColor: Maple.successSoft, alignItems: 'center', justifyContent: 'center' },
  payText: { flex: 1, minWidth: 0, gap: 2 },
  payDate: { fontSize: 17, fontWeight: '700', color: NAVY },
  payMethod: { fontSize: 16, color: BODY },
  payAmount: { fontSize: 19, fontWeight: '800', color: NAVY, marginRight: 14 },
  payAmountPhone: { fontSize: 15, marginRight: 2 },
  receipts: { flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'flex-start', paddingTop: 4 },
  receiptsText: { fontSize: 17, fontWeight: '600', color: BLUE },
  phoneRoot: { flex: 1, backgroundColor: CANVAS },
  phoneScroll: { paddingBottom: 40 },
  phoneTitle: { ...PAGE_TITLE_TYPE_PHONE, marginTop: 6, marginBottom: 12, paddingHorizontal: PHONE_INSET },
  phoneBody: { gap: 18, paddingHorizontal: PHONE_INSET, paddingTop: 18 },
});
