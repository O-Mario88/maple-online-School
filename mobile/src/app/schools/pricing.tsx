import Head from 'expo-router/head';
import { lazy, Suspense, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RefScale } from '@/features/public/home/RefScale';
import { HomeNav } from '@/features/public/HomeNav';
import { Brand } from '@/features/public/palette';
import { type PricingData, PricingTop, PricingTopPhone } from '@/features/public/schools/InstitutionPricing';
import { useSchoolsPricing } from '@/features/public/schools/schools-api';
import { EmptyState } from '@/components/ui/empty-state';
import { Button, Loading } from '@/components/ui/primitives';
import { LightOnly } from '@/hooks/use-theme';
import { mockData } from '@/lib/mock';
import { Maple } from '@/constants/maple';
import { PageScroll } from '@/components/shell/PageScroll';

/** The comparison, features and FAQs sit below the plans, so they load after them (their own script on the web). */
const PricingDetails = lazy(() => import('@/features/public/schools/PricingDetails').then((m) => ({ default: m.PricingDetails })));

/** From this width the page is the reference itself, scaled to fit. */
const DESKTOP_MIN = 1200;
const PHONE_MAX = 720;

/** The page around a state that is not the plans: loading, not loaded, or not published yet. */
function Holding({ children }: { children: React.ReactNode }) {
  return (
    <LightOnly>
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
        <HomeNav active="For Schools" />
        <PageScroll contentContainerStyle={styles.page}>
          <View style={styles.phone}>{children}</View>
        </PageScroll>
      </SafeAreaView>
    </LightOnly>
  );
}

/** A real build: the plans and the page's words Maple published through the API, in the same design. */
function LivePricing() {
  const live = useSchoolsPricing();
  if (live.status === 'ready') return <PricingPage d={live.page} />;
  if (live.status === 'loading') return <Holding><Loading label="Loading the plans" /></Holding>;
  if (live.status === 'unpublished') {
    return (
      <Holding>
        <EmptyState icon="layers" title="School plans aren’t published yet" body="Maple will publish its plans for schools here. Talk to us about your school in the meantime." />
      </Holding>
    );
  }
  return (
    <Holding>
      <EmptyState icon="alert" title="The plans didn’t load" body="Check your connection and try again." action={<Button label="Try again" variant="secondary" onPress={live.retry} />} />
    </Holding>
  );
}

/** Institutional Pricing (`/schools/pricing`): Launch, Growth and Enterprise, the full comparison, how it works and FAQs. */
export default function InstitutionPricingScreen() {
  const mock = useMemo(() => mockData(), []);
  if (!mock) return <LivePricing />;
  return <PricingPage d={mock.schoolAdmin} />;
}

function PricingPage({ d }: { d: PricingData }) {
  const { width } = useWindowDimensions();
  const head = (
    <Head>
      <title>Maple for Schools: Plans and Pricing</title>
      <meta name="description" content="Maple Launch, Growth and Enterprise: a complete digital school under your school's identity, with live classes, library, assessments, full accounting and School Network growth." />
    </Head>
  );

  if (width < DESKTOP_MIN) {
    return (
      <LightOnly>
        {head}
        <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
          <HomeNav active="For Schools" />
          <PageScroll contentContainerStyle={styles.page}>
            <View style={styles.phone}>
              <PricingTopPhone d={d} />
              <Suspense fallback={null}>
                <PricingDetails d={d} phone />
              </Suspense>
            </View>
          </PageScroll>
        </SafeAreaView>
      </LightOnly>
    );
  }

  return (
    <LightOnly>
      {head}
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
        <HomeNav active="For Schools" />
        <PageScroll style={styles.page}>
          <RefScale width={width}>
            <PricingTop d={d} />
            <Suspense fallback={null}>
              <PricingDetails d={d} />
            </Suspense>
          </RefScale>
        </PageScroll>
      </SafeAreaView>
    </LightOnly>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Brand.surface },
  page: { backgroundColor: Maple.canvas, paddingBottom: 40 },
  phone: { width: '100%', maxWidth: PHONE_MAX, alignSelf: 'center', gap: 18, padding: 16 },
});
