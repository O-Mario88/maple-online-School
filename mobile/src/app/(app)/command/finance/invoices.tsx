import { LiveInvoices } from '@/features/command/invoices/LiveInvoices';
import { CommandRoute } from '@/features/command/kit/CommandRoute';
import { InvoicesDesk, InvoicesPhone } from '@/features/command/views/InvoicesViews';

/** Maple Command › Finance › Invoices (`/(command)/finance/invoices`): the design's page, on the Go API in real builds. */
export default function InvoicesScreen() {
  return <CommandRoute desk={InvoicesDesk} phone={InvoicesPhone} live={LiveInvoices} title="Invoices" subtitle="Institution and learner billing" />;
}
