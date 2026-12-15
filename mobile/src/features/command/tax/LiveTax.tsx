/**
 * Maple Command › Finance › Tax & Compliance in real builds: the design's own page (TaxDesk on a desk, TaxPhone on a
 * phone, each in the Command frame) on a month of Maple's taxes from the Go API. Its controls go to the API: the
 * eFRIS sync and resend, a filing's payment, return and second-admin check, Maple's VAT registration, and the
 * compliance documents, which download from the archive. While the month loads, or when it doesn't, the frame stays
 * and says so.
 */
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import type { FormAsk } from '@/features/command/finance/FinForm';
import { CmdHead, type CmdMe, CommandDesk, CommandPhone } from '@/features/command/kit/CommandFrame';
import type { Filing } from '@/features/command/logic/tax';
import { monthOfRange } from '@/features/command/revenue/revenue-data';
import { type TaxDoc, TaxDesk, type TaxLive, TaxPhone } from '@/features/command/views/TaxViews';
import { useMe } from '@/lib/auth/auth-context';
import { saveFile } from '@/lib/files/save-file';
import { useUnreadCount } from '@/lib/inbox/queries';
import { pickUpload } from '@/lib/pick-file';
import type { TaxRow } from '@/mock/command-center/billing';

import { type TaxActions, useMapleTax, useTaxActions } from './tax-api';
import { obligationTitle, type TaxObligation, type TaxPage, taxBooks, VAT_DOC, VAT_DOC_NAME } from './tax-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };
const SEARCH = 'Search invoices, transactions, tax filings, institutions, or reference numbers...';
const PAY = 'Pay with URA’s PRN';
const FILE = 'Record the filed return';
const PDF = '.pdf,application/pdf';
const WEB_ONLY = 'Choosing a PDF needs Maple Command on the web.';
const ugx = (n: number) => `UGX ${n.toLocaleString('en-US')}`;

/** Asks for a PDF straight from the admin's tap (browsers only open the chooser from one), then sends it. */
async function withPdf(send: (file: NonNullable<Awaited<ReturnType<NonNullable<typeof pickUpload>>>>) => Promise<string | undefined>): Promise<string | undefined> {
  if (!pickUpload) return WEB_ONLY;
  const file = await pickUpload(PDF);
  if (!file) return 'Choose the PDF to send.';
  return send(file);
}

/** The form for an open filing, by where it stands: verify it, or pay and file it. */
function fileAsk(o: TaxObligation, act: TaxActions, today: string): FormAsk {
  const title = obligationTitle(o.obligation_type, o.period);
  if (o.status === 'AWAITING_VERIFICATION') {
    return {
      title: `Verify ${title}`,
      body: `Filed as ${o.filing_reference} and paid with PRN ${o.ura_prn}, ${ugx(o.amount_paid_ugx)}. A second admin checks the return and URA’s receipt; that closes it for good.`,
      fields: [],
      confirm: 'Verify',
      onSubmit: async () => (await act.verifyReturn(o.id)).error,
    };
  }
  const canPay = o.obligation_type === 'VAT_MONTHLY' && o.amount_paid_ugx < o.liability_ugx;
  const canFile = !o.filed_at;
  const actions = [...(canPay ? [PAY] : []), ...(canFile ? [FILE] : [])];
  const payElsewhere = o.obligation_type === 'VAT_MONTHLY' ? '' : ' It is paid from its own page in Finance.';
  return {
    title,
    body: `The ledger holds ${ugx(o.liability_ugx)} for ${o.period}; ${ugx(o.amount_paid_ugx)} is paid.${payElsewhere} A payment comes from the tax reserve bank with URA’s PRN; a filed return needs URA’s acknowledgement as a PDF, chosen next.`,
    fields: [
      ...(actions.length ? [{ key: 'action', label: 'Action', kind: 'choice' as const, options: actions }] : []),
      { key: 'reference', label: 'URA reference (the PRN, or the return’s acknowledgement number)', kind: 'text', placeholder: 'e.g. 2260001234567' },
      { key: 'paidOn', label: 'Paid on (for a payment)', kind: 'text', initial: today },
    ],
    confirm: 'Send',
    onSubmit: (v) => {
      const reference = (v.reference ?? '').trim();
      if (!actions.length) return 'There is nothing to record here yet.';
      if (!reference) return 'Give URA’s reference.';
      if (v.action === PAY) return act.payVAT(o.period, reference, (v.paidOn ?? '').trim()).then((r) => r.error);
      return withPdf(async (file) => (await act.fileReturn(o.id, reference, o.liability_ugx, file)).error);
    },
  };
}

/** The VAT certificate: downloaded once verified, verified by a second admin once recorded, or recorded first. */
function vatDoc(p: TaxPage, act: TaxActions, download: (id: string, name: string) => Promise<string | undefined>): TaxDoc {
  const reg = p.registration;
  if (reg?.verified) return { name: VAT_DOC_NAME, download: () => download(VAT_DOC, VAT_DOC_NAME) };
  if (reg) {
    return {
      name: VAT_DOC_NAME,
      ask: {
        title: 'Verify Maple’s VAT registration',
        body: `${reg.recorded_by} recorded TIN ${reg.tin}, VAT from ${reg.effective_from}. Check URA’s certificate: once verified, Maple’s sales carry 18% VAT from that day. The admin who recorded it can’t verify it.`,
        fields: [],
        confirm: 'Verify',
        onSubmit: async () => (await act.verifyVAT()).error,
      },
    };
  }
  return {
    name: VAT_DOC_NAME,
    ask: {
      title: 'Record Maple’s VAT registration',
      body: 'From URA’s VAT certificate: Maple’s TIN and the day VAT starts (today or later). A second admin verifies it before that day. Choose the certificate as a PDF next.',
      fields: [
        { key: 'tin', label: 'TIN (10 digits)', kind: 'text', placeholder: '1000123456' },
        { key: 'from', label: 'VAT starts (YYYY-MM-DD)', kind: 'text', initial: p.today },
      ],
      confirm: 'Choose the certificate',
      onSubmit: (v) => withPdf(async (file) => (await act.registerVAT((v.tin ?? '').trim(), (v.from ?? '').trim(), file)).error),
    },
  };
}

export function LiveTax(_: { title?: string }) {
  const { wide } = useShell();
  const [month, setMonth] = useState<string | null>(null);
  const q = useMapleTax(month);
  const act = useTaxActions();
  const me = useMe();
  const unread = useUnreadCount();
  const person: CmdMe = { name: me.data?.full_name ?? '', role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff', notifications: unread.data ?? 0 };
  const page = q.data;
  const books = useMemo(() => (page ? taxBooks(page) : null), [page]);
  const live = useMemo<TaxLive | null>(() => {
    if (!page || !books) return null;
    const byId = new Map(page.obligations.map((o) => [String(o.id), o]));
    const download = async (id: string, name: string) => {
      const r = await act.document(id);
      return r.error ?? (r.data ? saveFile(name, r.data, 'application/pdf') : undefined);
    };
    const others = page.documents.filter((d) => d.id !== VAT_DOC).map((d): TaxDoc => ({ name: d.name, download: () => download(d.id, d.name) }));
    return {
      monthLabel: books.monthLabel,
      range: books.range,
      setRange: (range) => setMonth(monthOfRange(range)),
      connected: page.efris.connected,
      lastSync: books.lastSync,
      pendingFilings: page.pending_filings,
      compliant: page.compliant,
      documents: [vatDoc(page, act, download), ...others],
      sync: async () => {
        const r = await act.sync(page.month);
        if (r.error) return r.error;
        const { submitted = 0, failed = 0 } = r.data ?? {};
        return `Synced with URA eFRIS: ${submitted} accepted${failed ? `, ${failed} refused (resend them from their rows)` : ''}.`;
      },
      resend: async (t: TaxRow) => {
        if (t.taxType === 'WHT') return 'Withholding is paid with the monthly WHT return; it isn’t sent to eFRIS.';
        const r = await act.resend(t.id);
        return r.error ?? `URA eFRIS accepted ${t.id}. Fiscal receipt ${r.data?.efris_receipt ?? ''}.`;
      },
      saleDocument: async (t, kind) => {
        const r = await act.saleDocument(t.id, kind);
        if (r.error || !r.data) return r.error ?? 'That document isn’t ready.';
        return saveFile(kind === 'invoice' ? `Tax Invoice ${t.invoice}.pdf` : `eFRIS Submission Receipt ${t.id}.pdf`, r.data, 'application/pdf');
      },
      efrisAsk: (t) =>
        t.efrisReceipt
          ? {
              title: `eFRIS fiscal document ${t.efrisReceipt}`,
              body: `URA eFRIS accepted ${t.id} (invoice ${t.invoice}, ${t.customer}): VAT UGX ${(t.tax ?? 0).toLocaleString('en-US')}. Its submission receipt carries the fiscal document number URA verifies.`,
              fields: [],
              confirm: 'Download the receipt',
              onSubmit: async () => {
                const r = await act.saleDocument(t.id, 'efris');
                return r.error ?? (r.data ? saveFile(`eFRIS Submission Receipt ${t.id}.pdf`, r.data, 'application/pdf') : undefined);
              },
            }
          : { title: `${t.id} isn’t in eFRIS yet`, body: `eFRIS hasn’t accepted this sale (${t.efris}). Resend it to eFRIS first.`, fields: [], confirm: 'Close', onSubmit: () => undefined },
      fileAsk: (f: Filing) => {
        const o = byId.get(f.id);
        return o ? fileAsk(o, act, page.today) : { title: f.title, body: 'This filing has moved on; reload the page.', fields: [], confirm: 'Close', onSubmit: () => undefined };
      },
    };
  }, [act, books, page]);
  if (books && live) {
    const c = { me: person, ranges: books.ranges, billing: books.billing };
    return wide ? <TaxDesk c={c} live={live} /> : <TaxPhone c={c} live={live} />;
  }
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load Tax & Compliance." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading Tax & Compliance" />
  );
  return wide ? (
    <CommandDesk me={person} search={SEARCH} active="Finance" sub="Tax & Compliance">
      <CmdHead icon="balance" section="Finance" title="Tax & Compliance" subtitle="Manage VAT, withholding tax, eFRIS compliance, regulatory reports, and financial controls for institutions and independent students." />
      {body}
    </CommandDesk>
  ) : (
    <CommandPhone me={person}>{body}</CommandPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
