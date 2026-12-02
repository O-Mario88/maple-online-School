/**
 * The public pricing page (Dec 2026 reference): the hero, the value points, the study passes with the
 * period toggle, the "Also on Maple" cards and the questions about paying. Sample builds draw
 * mock/pricing.ts; real builds draw the page Maple stored, with today's passes, from the API.
 */
import { useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PageScroll } from '@/components/shell/PageScroll';
import { Button, EmptyState, Loading } from '@/components/ui';
import { Maple, Space } from '@/constants/maple';
import { LightOnly } from '@/hooks/use-theme';
import { mockData } from '@/lib/mock';

import { HomeNav } from '../HomeNav';
import { PhoneBar } from '../PhoneBar';
import type { PricingPage as Page } from './pricing';
import { usePricing } from './pricing-api';
import { Also, Hero, Points, Questions } from './PricingParts';
import { Passes } from './PricingPasses';

/** From this width the page takes its desktop layout: the photo beside the copy, four cards in a row. */
const DESKTOP_MIN = 1000;
/** The design's content column. */
const COLUMN = 1680;

function Frame({ wide, children }: { wide: boolean; children: React.ReactNode }) {
  return (
    <LightOnly>
      <SafeAreaView style={s.safe} edges={['top', 'left', 'right']}>
        {wide ? <HomeNav wide active="Pricing" /> : <PhoneBar />}
        <PageScroll style={s.scroll} contentContainerStyle={s.content}>
          <View style={[s.column, !wide && s.columnPhone]}>{children}</View>
        </PageScroll>
      </SafeAreaView>
    </LightOnly>
  );
}

export function PricingView({ page, wide }: { page: Page; wide: boolean }) {
  return (
    <>
      <Hero page={page} wide={wide} />
      <Points page={page} wide={wide} />
      <Passes page={page} wide={wide} />
      <Also cards={page.also} wide={wide} />
      <Questions items={page.questions} />
    </>
  );
}

/** A real build: the page Maple stored, with the passes on sale today. */
function LivePricing({ wide }: { wide: boolean }) {
  const pricing = usePricing();
  return (
    <Frame wide={wide}>
      {pricing.data ? <PricingView page={pricing.data} wide={wide} /> : null}
      {pricing.isPending ? <Loading label="Loading pricing" /> : null}
      {pricing.isError ? (
        <EmptyState icon="alert" title="Pricing didn’t load" body="Check your connection and try again." action={<Button label="Try again" variant="secondary" onPress={() => void pricing.refetch()} />} />
      ) : null}
    </Frame>
  );
}

export function PricingPage() {
  const sample = useMemo(() => mockData()?.publicPages.pricingPage, []);
  const { width } = useWindowDimensions();
  const wide = width >= DESKTOP_MIN;
  if (!sample) return <LivePricing wide={wide} />;
  return (
    <Frame wide={wide}>
      <PricingView page={sample} wide={wide} />
    </Frame>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Maple.surface },
  scroll: { backgroundColor: Maple.canvas },
  content: { paddingBottom: Space.xxxl },
  column: { width: '100%', maxWidth: COLUMN, alignSelf: 'center', gap: Space.xl, paddingHorizontal: Space.huge, paddingTop: Space.xl },
  columnPhone: { paddingHorizontal: Space.md, paddingTop: Space.md, gap: Space.lg },
});
