import { Body } from '@/components/ui';
import { SheetButton } from '@/components/ui/Sheet';
import { formatMoney } from '@/lib/finance/fees';
import type { DuplicatePaymentError } from '@/lib/finance/queries';
import { timeOfDay } from '@/lib/format/dates';

interface Props {
  held: DuplicatePaymentError;
  amountMinor: number;
  currency: string;
  onConfirm: () => Promise<unknown>;
  onCancel: () => void;
}

/**
 * Asks before recording a second identical cash or bank payment: the API held it because the same
 * amount was entered on the invoice in the last 2 minutes (audit PV-001).
 */
export function DuplicatePaymentPrompt({ held, amountMinor, currency, onConfirm, onCancel }: Props) {
  return (
    <>
      <Body>{`${formatMoney(amountMinor, currency)} was recorded for this invoice at ${timeOfDay(held.recordedAt)} (${held.receipt}). Record it again?`}</Body>
      <SheetButton primary label="Record again" busyLabel="Recording…" onPress={onConfirm} />
      <SheetButton label="Cancel" onPress={onCancel} />
    </>
  );
}
