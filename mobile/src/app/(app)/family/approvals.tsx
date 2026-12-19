import { useMemo, useState } from 'react';

import { Badge, Banner, Button, Card, EmptyState, ErrorText, Loading, Row, Screen } from '@/components/ui';
import {
  useBookOfficeHour,
  useDecideParentApproval,
  useParentApprovals,
} from '@/features/parent/approvals-attendance-api';
import { ExamConsentCard } from '@/features/parent/ExamConsentCard';
import { PreviewScreen } from '@/features/preview/PreviewScreen';
import { formatMoney } from '@/lib/finance/fees';
import { mockData } from '@/lib/mock';
import { toast } from '@/lib/toast';

/** Inventory 56 (and 57's meeting booker): approve what your child asks to book; book a teacher's office hour. */
export default function ApprovalsScreen() {
  const mock = useMemo(() => mockData(), []);
  return mock ? <SampleApprovals /> : <LiveApprovals />;
}

function SampleApprovals() {
  const [done, setDone] = useState<Record<string, 'approved' | 'declined'>>({});
  const [booked, setBooked] = useState<Record<string, boolean>>({});
  return (
    <PreviewScreen title="Approvals" subtitle="Your child asks; you decide and pay in one tap">
      {(m) => (
        <>
          {m.family.approvals.map((a) => (
            <Card key={a.id} title={a.item} subtitle={`${a.child} asked ${a.requested}`} icon="check">
              <Row
                icon="person"
                title={a.teacher}
                detail={`${a.verified ? 'Verified educator' : 'Not verified'} · rated ${a.rating}`}
                badge={<Badge label={formatMoney(a.priceUGX, 'UGX')} tone="accent" />}
              />
              {done[a.id] ? (
                <Banner tone={done[a.id] === 'approved' ? 'good' : 'info'} title={done[a.id] === 'approved' ? 'Approved and paid by MTN MoMo' : 'Declined; your child has been told'} />
              ) : (
                <Row
                  title="Your decision"
                  badge={
                    <>
                      <Button label="Approve and pay" compact icon="check" onPress={() => setDone({ ...done, [a.id]: 'approved' })} />
                      <Button label="Decline" compact variant="secondary" onPress={() => setDone({ ...done, [a.id]: 'declined' })} />
                    </>
                  }
                />
              )}
            </Card>
          ))}
          <Card title="Teacher office hours" subtitle="Book a meeting" icon="calendar">
            {m.family.officeHours.map((o) => (
              <Row
                key={o.slot}
                icon="calendar"
                title={o.teacher}
                detail={`${o.slot} · ${o.place}`}
                badge={
                  booked[o.slot] ? (
                    <Badge label="Booked" tone="good" />
                  ) : (
                    <Button
                      label="Book"
                      compact
                      variant="secondary"
                      onPress={() => {
                        setBooked((prev) => ({ ...prev, [o.slot]: true }));
                        toast('Booked. We’ve told the teacher and added it to your calendar.');
                      }}
                    />
                  )
                }
              />
            ))}
          </Card>
        </>
      )}
    </PreviewScreen>
  );
}

function LiveApprovals() {
  const query = useParentApprovals();
  const decide = useDecideParentApproval();
  const book = useBookOfficeHour();

  return (
    <Screen title="Approvals" subtitle="Your child asks; you decide and pay in one tap" width="wide">
      {query.isPending ? <Loading label="Loading approval requests" /> : null}
      {query.isError ? <ErrorText message={query.error.message} /> : null}
      <ExamConsentCard />
      {!query.isPending && !query.isError && (query.data?.approvals.length ?? 0) === 0 ? (
        <EmptyState icon="check" title="No approval requests" body="Booking requests from your children will appear here." />
      ) : null}
      {(query.data?.approvals ?? []).map((a) => (
        <Card key={a.id} title={a.item} subtitle={`${a.child} asked ${a.requested}`} icon="check">
          <Row
            icon="person"
            title={a.teacher}
            detail={`${a.verified ? 'Verified educator' : 'Not verified'} · rated ${a.rating}`}
            badge={<Badge label={formatMoney(a.price_ugx, 'UGX')} tone="accent" />}
          />
          {a.status === 'approved' || a.status === 'declined' ? (
            <Banner
              tone={a.status === 'approved' ? 'good' : 'info'}
              title={a.status === 'approved' ? `Approved and paid by ${a.payment_method || 'MTN MoMo'}` : 'Declined; your child has been told'}
            />
          ) : (
            <Row
              title="Your decision"
              badge={
                <>
                  <Button
                    label="Approve and pay"
                    compact
                    icon="check"
                    onPress={() =>
                      decide.mutate(
                        { id: a.id, decision: 'approved', paymentMethod: 'MTN MoMo' },
                        { onSuccess: () => toast('Approved and paid by MTN MoMo.') },
                      )
                    }
                  />
                  <Button
                    label="Decline"
                    compact
                    variant="secondary"
                    onPress={() =>
                      decide.mutate(
                        { id: a.id, decision: 'declined' },
                        { onSuccess: () => toast('Declined; your child has been told.') },
                      )
                    }
                  />
                </>
              }
            />
          )}
        </Card>
      ))}
      <Card title="Teacher office hours" subtitle="Book a meeting" icon="calendar">
        {(query.data?.office_hours ?? []).map((o) => (
          <Row
            key={o.id}
            icon="calendar"
            title={o.teacher}
            detail={`${o.slot} · ${o.place}`}
            badge={
              o.booked ? (
                <Badge label="Booked" tone="good" />
              ) : (
                <Button
                  label="Book"
                  compact
                  variant="secondary"
                  onPress={() =>
                    book.mutate(o.id, {
                      onSuccess: () => toast('Booked. We’ve told the teacher and added it to your calendar.'),
                    })
                  }
                />
              )
            }
          />
        ))}
      </Card>
    </Screen>
  );
}
