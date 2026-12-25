import { Banner, Button, Card, Grid, KeyValue, ProgressBar, Row } from '@/components/ui';
import { formatMoney } from '@/lib/finance/fees';

import type { LiveEventFacts } from './event';

/** Fewer seats left than this shows the seats bar in the warning colour. */
const FEW_SEATS = 50;

/** Inventory 9, the approved design: a public page for one live event, with seats and booking. */
export function EventView({ e, onBook }: { e: LiveEventFacts; onBook: () => void }) {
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
          <ProgressBar label={`${taken} of ${e.seats} booked`} value={e.seats > 0 ? taken / e.seats : 0} tone={e.seatsLeft < FEW_SEATS ? 'warning' : 'accent'} />
          <KeyValue
            items={[
              { label: 'Price', value: formatMoney(e.priceUGX, 'UGX') },
              { label: 'Seats left', value: String(e.seatsLeft) },
              { label: 'Recording', value: 'Included for 30 days' },
            ]}
          />
          <Button label={`Book for ${formatMoney(e.priceUGX, 'UGX')}`} icon="wallet" onPress={onBook} />
        </Card>
      </Grid>
    </>
  );
}
