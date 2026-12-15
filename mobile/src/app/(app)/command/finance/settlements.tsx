import { SettlementsDesk, SettlementsPhone } from '@/features/command/finance/SettlementsViews';
import { CommandRoute } from '@/features/command/kit/CommandRoute';
import { LiveSettlements } from '@/features/command/settlements/LiveSettlements';

/** Maple Command › Finance › Settlement Reconciliation (`/(command)/finance/settlements`). */
export default function SettlementsScreen() {
  return <CommandRoute desk={SettlementsDesk} phone={SettlementsPhone} live={LiveSettlements} title="Settlement Reconciliation" subtitle="Provider batches matched to bank deposits" />;
}
