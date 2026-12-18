import { useMemo } from 'react';

import { Screen, useShell } from '@/components/ui';
import { FamilyInvoicesCard, SchoolFeesCards } from '@/features/finance/FeesCards';
import { FeesProgressDesk, FeesProgressPhone } from '@/features/parent/fees/FeesProgressViews';
import { LiveFeesProgress } from '@/features/parent/fees/LiveFeesProgress';
import { useMe } from '@/lib/auth/auth-context';
import { financeSchools } from '@/lib/finance/fees';
import { mockData } from '@/lib/mock';

/**
 * Fees. A parent sees Fees & learning progress (Edwin, 18 Dec 2026): the design's sample in the design build, the
 * chosen child's records otherwise. Learners and school finance staff keep their fees cards (playbook section 11A).
 */
export default function FeesScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  const me = useMe();
  const role = me.data?.role;
  const schools = me.data ? financeSchools(me.data.memberships) : [];

  if (role === 'parent') {
    if (!mock) return <LiveFeesProgress />;
    const p = mock.portal.parent;
    return wide ? <FeesProgressDesk p={p} /> : <FeesProgressPhone p={p} />;
  }
  return (
    <Screen width="wide" title="Fees" subtitle="Invoices, balances and payments">
      {role === 'student' ? <FamilyInvoicesCard /> : null}
      {schools.map((s) => (
        <SchoolFeesCards key={s.id} school={s} />
      ))}
    </Screen>
  );
}
