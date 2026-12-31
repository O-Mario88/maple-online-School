import { useMemo, useState } from 'react';

import { Badge, Banner, Button, Card, Chip, ChipRow, EmptyState, ErrorText, Field, Loading, Row, Screen, Segmented } from '@/components/ui';
import { useExcuseAbsence, useParentAttendance } from '@/features/parent/approvals-attendance-api';
import { useChosenChildLearner } from '@/features/parent/frame-api';
import { PreviewScreen } from '@/features/preview/PreviewScreen';
import { mockData } from '@/lib/mock';
import { toast } from '@/lib/toast';

const TONE = { present: 'good', late: 'warning', excused: 'info', absent: 'danger' } as const;

/** Inventory 53: a child's attendance and a one-tap excused absence. */
export default function FamilyAttendanceScreen() {
  const design = useMemo(() => mockData() != null, []);
  return design ? <DesignAttendance /> : <LiveFamilyAttendance />;
}

function DesignAttendance() {
  const [child, setChild] = useState('k1');
  const [reason, setReason] = useState<'Sick' | 'Offline' | 'Family'>('Sick');
  const [note, setNote] = useState('');
  const [sent, setSent] = useState(false);
  return (
    <PreviewScreen title="Attendance" subtitle="Every school day, and a quick way to tell the school when your child can't come">
      {(m) => (
        <>
          <Segmented label="Child" options={m.family.children.map((c) => ({ value: c.id, label: c.name }))} value={child} onChange={setChild} />
          <Card title="Excuse an absence" subtitle="The class teacher sees it before the register" icon="calendar">
            <ChipRow>
              {(['Sick', 'Offline', 'Family'] as const).map((r) => (
                <Chip key={r} label={r} selected={r === reason} onPress={() => setReason(r)} />
              ))}
            </ChipRow>
            <Field label="Note (optional)" value={note} onChangeText={setNote} placeholder="e.g. Fever, back on Monday" />
            {sent ? <Banner tone="good" title="Sent to the school" body="Saved with today's date and your name." /> : null}
            <Button label="Excuse today" icon="check" onPress={() => setSent(true)} />
          </Card>
          <Card title="This week" icon="check">
            {m.family.attendanceFeed.map((d) => (
              <Row
                key={d.day}
                icon={d.status === 'present' ? 'check' : d.status === 'late' ? 'clock' : 'info'}
                title={d.day}
                detail={d.detail}
                badge={<Badge label={d.status} tone={TONE[d.status as keyof typeof TONE]} />}
              />
            ))}
          </Card>
        </>
      )}
    </PreviewScreen>
  );
}

function LiveFamilyAttendance() {
  // The page follows the child chosen in the top bar, so nobody excuses the wrong one; the switch here picks another.
  const chosen = useChosenChildLearner().learner;
  const [pick, setPick] = useState<{ id: number; under: number | undefined } | null>(null);
  const picked = pick && pick.under === chosen ? pick.id : chosen;
  const query = useParentAttendance(picked);
  const excuse = useExcuseAbsence();
  const [reason, setReason] = useState<'Sick' | 'Offline' | 'Family'>('Sick');
  const [note, setNote] = useState('');
  const [sent, setSent] = useState(false);

  const children = query.data?.children ?? [];
  const activeChild = children.find((c) => c.id === picked) ?? children[0];
  const feed = query.data?.feed ?? [];

  return (
    <Screen title="Attendance" subtitle="Every school day, and a quick way to tell the school when your child can't come" width="wide">
      {query.isPending ? <Loading label="Loading attendance" /> : null}
      {query.isError ? <ErrorText message={query.error.message} /> : null}
      {!query.isPending && !query.isError && children.length === 0 ? (
        <EmptyState icon="people" title="No linked children yet" body="Once a child is linked and approved on your family account, their attendance appears here." />
      ) : null}
      {children.length > 0 && activeChild ? (
        <>
          <Segmented
            label="Child"
            options={children.map((c) => ({ value: String(c.id), label: c.name }))}
            value={String(activeChild.id)}
            onChange={(v) => {
              const id = Number(v);
              setPick({ id, under: chosen });
              setSent(false);
              excuse.reset();
            }}
          />
          <Card title="Excuse an absence" subtitle="The class teacher sees it before the register" icon="calendar">
            <ChipRow>
              {(['Sick', 'Offline', 'Family'] as const).map((r) => (
                <Chip key={r} label={r} selected={r === reason} onPress={() => setReason(r)} />
              ))}
            </ChipRow>
            <Field label="Note (optional)" value={note} onChangeText={setNote} placeholder="e.g. Fever, back on Monday" />
            {sent ? <Banner tone="good" title="Sent to the school" body="Saved with today's date and your name." /> : null}
            {excuse.isError ? <ErrorText message={excuse.error.message} /> : null}
            <Button
              label="Excuse today"
              icon="check"
              disabled={excuse.isPending}
              onPress={() => {
                setSent(false);
                excuse.mutate(
                  {
                    child_user_id: activeChild.id,
                    reason,
                    note,
                  },
                  {
                    onSuccess: () => {
                      setSent(true);
                      setNote('');
                      toast('Absence excuse sent to the school.');
                    },
                  },
                );
              }}
            />
          </Card>
          <Card title="This week" icon="check">
            {!query.isPending && feed.length === 0 ? (
              <EmptyState icon="calendar" title="No register yet" body="Attendance appears here once the class teacher takes the register." />
            ) : null}
            {feed.map((d) => (
              <Row
                key={d.id}
                icon={d.status === 'present' ? 'check' : d.status === 'late' ? 'clock' : 'info'}
                title={d.day}
                detail={d.detail}
                badge={<Badge label={d.status} tone={TONE[d.status as keyof typeof TONE] ?? 'info'} />}
              />
            ))}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
