import { Banner, Button, Card, EmptyState, KeyValue, Row, Screen } from '@/components/ui';
import { PreviewScreen, PublicFrame } from '@/features/preview/PreviewScreen';
import { mockData } from '@/lib/mock';
import { formatMoney } from '@/lib/finance/fees';
import { router } from 'expo-router';
import { SAMPLE_CHECKOUT } from '@/lib/navigation';

/**
 * A real build without a link: a digest opens only from the private link its parent was sent
 * (/p/digest/<token>), so this says how it arrives rather than showing anyone's week.
 */
function DigestWithoutLink() {
  return (
    <PublicFrame>
      <Screen title="This week at school" subtitle="Your weekly summary from Maple" width="narrow">
        <EmptyState
          icon="lock"
          title="Open your digest from its link"
          body="Each week Maple sends parents a private link to their child's digest by WhatsApp or SMS. Open the newest one."
          action={<Button label="Sign in to see every week" onPress={() => router.push('/sign-in')} />}
        />
      </Screen>
    </PublicFrame>
  );
}

/** Inventory 11: the weekly family digest, opened from WhatsApp or SMS without signing in. */
export default function DigestScreen() {
  if (!mockData()) return <DigestWithoutLink />;
  return (
    <PreviewScreen publicNav title="This week at school" subtitle="Your weekly summary from Maple">
      {(m) => {
        const d = m.publicPages.digest;
        return (
          <>
            <Card title={d.child} subtitle={d.week} icon="person">
              <KeyValue
                items={[
                  { label: 'Attendance', value: d.attendance },
                  { label: 'Fees still due', value: formatMoney(d.balanceUGX, 'UGX') },
                ]}
              />
            </Card>
            <Card title="Mastered this week" icon="star">
              {d.mastered.map((s) => (
                <Row key={s} icon="check" title={s} />
              ))}
            </Card>
            <Button label="Pay fees" icon="wallet" onPress={() => router.push(SAMPLE_CHECKOUT)} />
            <Banner tone="info" title="Private link" body={`${d.expires}. Sign in to see everything.`} />
          </>
        );
      }}
    </PreviewScreen>
  );
}
