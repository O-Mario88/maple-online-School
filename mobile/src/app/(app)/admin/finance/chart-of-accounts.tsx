import { ChartDesk, ChartPhone } from '@/features/school/accounting/ChartViews';
import { AdminRoute } from '@/features/school/kit/AdminRoute';
import { LiveChart } from '@/features/school/live/LiveChart';

/** School admin › Accounting › Chart of Accounts (`/(school-admin)/finance/chart-of-accounts`). */
export default function ChartOfAccountsScreen() {
  return <AdminRoute desk={ChartDesk} phone={ChartPhone} live={LiveChart} title="Chart of Accounts" subtitle="Income, expense, asset, liability and equity accounts" />;
}
