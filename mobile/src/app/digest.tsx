import { Banner, Button, Card, EmptyState, KeyValue, Loading, Row, Screen } from '@/components/ui';
import { PreviewScreen, PublicFrame } from '@/features/preview/PreviewScreen';
import { openAfterSignIn } from '@/lib/auth/after-sign-in';
import { useAuth, useMe } from '@/lib/auth/auth-context';
import { mockData } from '@/lib/mock';
import { formatMoney } from '@/lib/finance/fees';
import { Redirect, router } from 'expo-router';
import { SAMPLE_CHECKOUT } from '@/lib/navigation';

/**
 * A real build without a link: a digest opens only from the private link its parent was sent
 * (/p/digest/<token>), so this says how it arrives rather than showing anyone's week.
 */
function DigestWithoutLink() {
  const signInForWeek = () => {
    openAfterSignIn('/digest');
    router.push('/sign-in');
  };
  return (
    <PublicFrame>
      <Screen title="This week at school" subtitle="Your weekly summary from Maple" width="narrow">
        <EmptyState
          icon="lock"
          title="Open your digest from its link"
          body="Each week Maple sends parents a private link to their child's digest by WhatsApp or SMS. Open the newest one."
          action={<Button label="Sign in to see every week" onPress={signInForWeek} />}
        />
      </Screen>
    </PublicFrame>
  );
}

/** A signed-in parent has their children's weeks on their own page; anyone else is told how a digest arrives. */
function RealDigest() {
  const { status } = useAuth();
  const me = useMe();
  if (status === 'signedIn' && me.isPending) return <Loading label="Opening your week" />;
  if (me.data?.role === 'parent') return <Redirect href="/family/academics/week" />;
  return <DigestWithoutLink />;
}

/** Inventory 11: the weekly family digest, opened from WhatsApp or SMS without signing in. */
export default function DigestScreen() {
  if (!mockData()) return <RealDigest />;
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
