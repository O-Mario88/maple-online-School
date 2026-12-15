import { type Href, router } from 'expo-router';

import { Badge, Body, Button, Card, Row, Screen, useShell } from '@/components/ui';
import { PricingDesk } from '@/features/access/PricingDesk';
import { PricingPhone } from '@/features/access/PricingPhone';
import { useAccess } from '@/lib/access/access-context';
import { useMe } from '@/lib/auth/auth-context';

function LivePlans() {
  const me = useMe();
  const { access } = useAccess();
  return (
    <Screen back title="Plans & Access" subtitle="Your current Maple access standing">
      <Card title="Account standing" icon="wallet">
        <Row
          icon="person"
          title={me.data?.full_name ?? 'Account'}
          detail={me.data?.role ?? 'Member'}
          badge={<Badge label={access?.phase ?? 'Active'} tone="good" />}
        />
        <Body muted>School fees and invoices are managed under Fees & Statements.</Body>
        <Button label="Open Fees & Statements" icon="wallet" onPress={() => router.push('/fees' as Href)} />
      </Card>
    </Screen>
  );
}

/**
 * Pricing: the plans that continue the free month, in the menu for learners, teachers and schools.
 * Once the month has ended the app sends people here.
 */
export default function PricingScreen() {
  const { access } = useAccess();
  const { wide } = useShell();
  if (!access) return <LivePlans />;
  return wide ? <PricingDesk /> : <PricingPhone />;
}
