import { type Href, router } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Banner, Button, Card, EmptyState, Grid, KeyValue, Loading, ProgressBar, Row } from '@/components/ui';
import { PreviewScreen } from '@/features/preview/PreviewScreen';
import { type NextEventState, useNextLiveEvent } from '@/features/public/live/live-api';
import { HomeNav } from '@/features/public/HomeNav';
import { Brand } from '@/features/public/palette';
import { LightOnly } from '@/hooks/use-theme';
import { formatMoney } from '@/lib/finance/fees';
import { mockData } from '@/lib/mock';
import { SAMPLE_CHECKOUT } from '@/lib/navigation';

/**
 * A real build's /event: the next live event Maple has published, opened on its own live class page
 * (/live/:slug), which has its seats and booking. When none is open, or it can't tell, it says so.
 */
function NextLiveEventBody({ next }: { next: NextEventState }) {
  if (next.status === 'none')
    return (
      <EmptyState
        icon="live"
        title="No live event is open right now"
        body="When Maple opens a live revision class, this link takes you straight to it."
        action={<Button label="Explore lessons" variant="secondary" onPress={() => router.push('/explore' as Href)} />}
      />
    );
  if (next.status === 'failed')
    return <EmptyState icon="alert" title="The live event didn’t load" body="Check your connection and try again." action={<Button label="Try again" variant="secondary" onPress={next.retry} />} />;
  return <Loading label="Opening the next live event" />;
}

function NextLiveEvent() {
  const next = useNextLiveEvent();
  const slug = next.status === 'ready' ? next.slug : null;
  useEffect(() => {
    if (slug) router.replace(`/live/${slug}` as Href);
  }, [slug]);
  return (
    <LightOnly>
      <SafeAreaView style={styles.safe}>
        <HomeNav active="Live Classes" />
        <NextLiveEventBody next={next} />
      </SafeAreaView>
    </LightOnly>
  );
}

/** Inventory 9: a public page for one live event, with seats and booking. */
export default function EventScreen() {
  const mock = useMemo(() => mockData(), []);
  if (!mock) return <NextLiveEvent />;
  return (
    <PreviewScreen publicNav back title="Live event" subtitle="Book a seat; pay with MTN, Airtel or card">
      {(m) => {
        const e = m.publicPages.liveEvent;
        const taken = e.seats - e.seatsLeft;
        return (
          <>
            <Banner tone="info" title={e.title} body={`${e.teacher} · ${e.when}`} />
            <Grid min={300}>
              <Card title="What you'll cover" icon="map">
                {e.syllabus.map((s) => (
                  <Row key={s} icon="check" title={s} />
                ))}
              </Card>
              <Card title="Seats" icon="people">
                <ProgressBar label={`${taken} of ${e.seats} booked`} value={taken / e.seats} tone={e.seatsLeft < 50 ? 'warning' : 'accent'} />
                <KeyValue
                  items={[
                    { label: 'Price', value: formatMoney(e.priceUGX, 'UGX') },
                    { label: 'Seats left', value: String(e.seatsLeft) },
                    { label: 'Recording', value: 'Included for 30 days' },
                  ]}
                />
                <Button label={`Book for ${formatMoney(e.priceUGX, 'UGX')}`} icon="wallet" onPress={() => router.push(SAMPLE_CHECKOUT)} />
              </Card>
            </Grid>
          </>
        );
      }}
    </PreviewScreen>
  );
}

const styles = StyleSheet.create({ safe: { flex: 1, backgroundColor: Brand.surface } });
