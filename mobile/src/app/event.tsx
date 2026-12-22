import { type Href, router } from 'expo-router';
import { useMemo } from 'react';

import { Button, EmptyState, Loading, Screen } from '@/components/ui';
import { PreviewScreen, PublicFrame } from '@/features/preview/PreviewScreen';
import { eventFromLive, useNextEventPage } from '@/features/public/live/event';
import { EventView } from '@/features/public/live/EventView';
import { useRegister } from '@/features/public/live/live-register';
import { mockData } from '@/lib/mock';
import { SAMPLE_CHECKOUT } from '@/lib/navigation';

const TITLE = 'Live event';
const SUBTITLE = 'Book a seat; pay with MTN, Airtel or card';

/**
 * A real build: the approved event page for the next live event Maple has published, from its live class page on
 * the API. Booking enrols the learner as the live class page does. When none is open, or it can't tell, it says so.
 */
function NextLiveEvent() {
  const next = useNextEventPage();
  const book = useRegister(next.status === 'ready' ? next.page : null);
  let body;
  if (next.status === 'ready') body = <EventView e={next.event} onBook={book} />;
  else if (next.status === 'none')
    body = (
      <EmptyState
        icon="live"
        title="No live event is open right now"
        body="When Maple opens a live revision class, this link takes you straight to it."
        action={<Button label="Explore lessons" variant="secondary" onPress={() => router.push('/explore' as Href)} />}
      />
    );
  else if (next.status === 'failed')
    body = <EmptyState icon="alert" title="The live event didn’t load" body="Check your connection and try again." action={<Button label="Try again" variant="secondary" onPress={next.retry} />} />;
  else body = <Loading label="Opening the next live event" />;
  return (
    <PublicFrame>
      <Screen back title={TITLE} subtitle={SUBTITLE} width="wide">
        {body}
      </Screen>
    </PublicFrame>
  );
}

/**
 * Inventory 9: a public page for one live event, with seats and booking. The design draws the sample live class, the
 * next live event the design database holds, so both builds show the same event (aligned samples, Edwin 16 Dec).
 */
export default function EventScreen() {
  const mock = useMemo(() => mockData(), []);
  if (!mock) return <NextLiveEvent />;
  return (
    <PreviewScreen publicNav back title={TITLE} subtitle={SUBTITLE}>
      {(m) => <EventView e={eventFromLive(m.publicPages.liveSession)} onBook={() => router.push(SAMPLE_CHECKOUT)} />}
    </PreviewScreen>
  );
}
