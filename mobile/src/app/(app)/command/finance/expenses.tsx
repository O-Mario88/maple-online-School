import { LiveExpenses } from '@/features/command/expenses/LiveExpenses';
import { ExpensesDesk, ExpensesPhone } from '@/features/command/finance/ExpensesViews';
import { CommandRoute } from '@/features/command/kit/CommandRoute';

/** Maple Command › Finance › Corporate Expenses & Accounts Payable (`/(command)/finance/expenses`): the design's page, on the Go API in real builds. */
export default function ExpensesScreen() {
  return <CommandRoute desk={ExpensesDesk} phone={ExpensesPhone} live={LiveExpenses} title="Corporate Expenses" subtitle="Operating costs and accounts payable" />;
}
