/**
 * The parent's Fees & learning progress page in the real app: the approved design (FeesProgressViews) drawn with the
 * chosen child's records from the Go API, its controls calling the API.
 */
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Body, Button, ErrorText, Field, Loading, useShell } from '@/components/ui';
import { Modal } from '@/components/ui/Modal';
import { PayPanel } from '@/features/finance/FeesCards';
import { useParentFrame } from '@/features/parent/frame-api';
import { childLearner } from '@/features/parent/frame-data';
import { useCurrentChild } from '@/features/portal/PortalFrame';
import type { FeePayment, ParentFeesPortalData } from '@/features/portal/portalTypes';
import { CANVAS, WHITE } from '@/features/portal/tokens';
import { Maple } from '@/constants/maple';
import { useSendEncouragement } from '@/lib/mastery/collaborative';
import { toast } from '@/lib/toast';

import { feesPdfs, useChildInvoices, useInvoicePayments, useMonthlyReport, useTermProgress } from './fees-api';
import { adaptFees, termInvoice, termLabel } from './fees-data';
import { firstName } from './fees-words';
import { type FeesProgressLive, FeesProgressDesk, FeesProgressPhone } from './FeesProgressViews';

/** The most an encouragement may say. */
const MESSAGE_MOST = 500;

function Sheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: React.ReactNode }) {
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
        <Pressable style={styles.sheet} onPress={() => undefined}>
          <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetBody}>{children}</ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function EncourageSheet({ child, name, onDone }: { child: number; name: string; onDone: () => void }) {
  const send = useSendEncouragement(child);
  const [message, setMessage] = useState(`Well done this term, ${name}! I’m proud of how hard you are working.`);
  const submit = () =>
    send.mutate(message.trim(), {
      onSuccess: () => {
        toast(`Encouragement sent to ${name}.`);
        onDone();
      },
      onError: (e) => toast(e.message),
    });
  return (
    <>
      <Body>Send {name} a private note of encouragement. Only {name} sees it.</Body>
      <Field label="Your message" value={message} onChangeText={setMessage} multiline maxLength={MESSAGE_MOST} />
      <Button label="Send encouragement" busyLabel="Sending…" busy={send.isPending} onPress={submit} disabled={!message.trim()} />
      <Button label="Cancel" variant="secondary" onPress={onDone} />
    </>
  );
}

export function LiveFeesProgress() {
  const { wide } = useShell();
  const frame = useParentFrame();
  const [current] = useCurrentChild();
  const child = childLearner(frame, current);
  const [term, setTerm] = useState<number | undefined>(undefined);
  const [sheet, setSheet] = useState<'pay' | 'encourage' | null>(null);

  const progress = useTermProgress(child, term);
  const invoices = useChildInvoices(child);
  const invoice = progress.data && invoices.data ? termInvoice(invoices.data, progress.data.term.id) : undefined;
  const payments = useInvoicePayments(invoice?.id);
  // The month's report is an extra: while it loads, or if it can't be read, the page goes on without its card.
  const report = useMonthlyReport(child);

  const fees = useMemo(
    () =>
      progress.data && invoices.data && (!invoice || payments.data)
        ? adaptFees({ progress: progress.data, invoices: invoices.data, payments: payments.data ?? [], report: report.data, today: new Date() })
        : null,
    [progress.data, invoices.data, invoice, payments.data, report.data],
  );

  const failed = progress.error ?? invoices.error ?? payments.error;
  if (failed) {
    return (
      <View style={styles.state}>
        <ErrorText message={failed.message} />
        <Button label="Try again" onPress={() => void Promise.all([progress.refetch(), invoices.refetch(), payments.refetch()])} />
      </View>
    );
  }
  if (!frame || !fees || child === undefined) {
    return (
      <View style={styles.state}>
        <Loading label="Loading fees and learning progress" />
      </View>
    );
  }

  const name = firstName(fees.learner);
  const said = (problem: string | undefined, done: string) => toast(problem ?? done);
  const live: FeesProgressLive = {
    onTerm: (label) => setTerm(progress.data?.terms.find((t) => termLabel(t.name) === label)?.id),
    onStatement: () => {
      if (!invoice) {
        toast(`There is no statement until the school bills ${fees.term}.`);
        return;
      }
      void feesPdfs.statement(child, invoice.school).then((p) => said(p, 'Statement downloaded.'));
    },
    onPay: () => setSheet('pay'),
    onInvoice: () => invoice && void feesPdfs.invoice(invoice.id, invoice.number).then((p) => said(p, `Invoice ${invoice.number} downloaded.`)),
    onEncourage: () => setSheet('encourage'),
    onProgress: () => router.push('/family/academics'),
    onReceipt: (pay: FeePayment) => pay.id !== undefined && void feesPdfs.receipt(pay.id).then((p) => said(p, `Receipt for ${pay.date} downloaded.`)),
    onReceipts: () => invoice && void feesPdfs.receipts(invoice.id, invoice.number).then((p) => said(p, 'Receipts downloaded.')),
  };
  const p: ParentFeesPortalData = { me: frame.me, children: frame.list, fees };
  const closePay = () => {
    setSheet(null);
    void invoices.refetch();
    void payments.refetch();
  };

  return (
    <>
      {wide ? <FeesProgressDesk p={p} live={live} /> : <FeesProgressPhone p={p} live={live} />}
      <Sheet open={sheet === 'pay' && invoice !== undefined} onClose={closePay}>
        {invoice ? <PayPanel invoice={invoice} onDone={closePay} /> : null}
      </Sheet>
      <Sheet open={sheet === 'encourage'} onClose={() => setSheet(null)}>
        <EncourageSheet child={child} name={name} onDone={() => setSheet(null)} />
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  state: { flex: 1, backgroundColor: CANVAS, padding: 32, alignItems: 'center', justifyContent: 'center', gap: 14 },
  backdrop: { flex: 1, backgroundColor: Maple.overlay, alignItems: 'center', justifyContent: 'center', padding: 20 },
  sheet: { width: '100%', maxWidth: 480, maxHeight: '90%', borderRadius: 16, backgroundColor: WHITE },
  sheetBody: { padding: 22, gap: 14 },
});
