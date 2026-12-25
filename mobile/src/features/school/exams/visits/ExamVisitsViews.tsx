/**
 * School admin › Physical verification (Edwin's School Connect mockup 17, approved 19 Dec 2026): the day's appointments,
 * the candidate being checked in with their originals, identity and signature, and the board's evidence of registration.
 */
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { Button } from '@/components/ui';
import { Space } from '@/constants/maple';
import { ExamFrame } from '@/features/school/exams/ExamFrame';
import type { Saved } from '@/features/school/exams/form';
import type { AdminMe } from '@/features/school/kit/AdminKit';
import type { LocalFile } from '@/lib/network/feedback-media';
import type { MockData } from '@/mock';

import { AppointmentsCard } from './AppointmentsCard';
import { CheckInCard } from './CheckInCard';
import { adaptCheckIn, adaptDay, type ExamVisitsInput, type RegistrationForm, type VisitFile, type VisitTimes } from './examVisits';
import { RegistrationCard } from './RegistrationCard';
import { type EvidenceDecision, EvidenceSheet, MissedSheet, RefusedSheet, type SignatureForm, SignSheet, TimesSheet } from './VisitSheets';

export const EXAM_VISITS_TITLE = 'Physical verification';
export const EXAM_VISITS_LINE = 'Check in the candidates who come with their original documents, and record their official registration.';
/** Below this the registration sits under the check-in instead of beside it. */
const THREE_COLUMNS = 1280;

export interface ExamVisitsLive {
  day: (day: string) => void;
  /** The candidate opened; without one a wide page shows the first of the day. */
  picked: number | null;
  pick: (id: number | null) => void;
  checkIn: (app: number, here: boolean) => Promise<void>;
  original: (app: number, key: string, seen: boolean) => Promise<void>;
  identity: (app: number, matched: boolean) => Promise<void>;
  sign: (app: number, f: SignatureForm) => Saved;
  verify: (app: number) => Promise<void>;
  missed: (app: number) => Saved;
  open: (app: number, f: VisitFile) => void;
  slip: (app: number, reference: string) => Promise<void>;
  browse: (app: number) => void;
  upload: (app: number, f: LocalFile) => void;
  evidence: (app: number, doc: number, d: EvidenceDecision) => Saved;
  confirm: (app: number, f: RegistrationForm) => Saved;
  sent: (app: number) => Promise<void>;
  refused: (app: number, reason: string) => Saved;
  addTimes: (t: VisitTimes) => Saved;
}

type Admin = { me: AdminMe; examVisits: Pick<MockData['schoolAdmin']['examVisits'], 'day'> };

interface PageProps {
  a: { me: AdminMe; examVisits: { day: ExamVisitsInput } };
  live?: ExamVisitsLive;
  phone?: boolean;
}

type Open = 'sign' | 'missed' | 'evidence' | 'refused' | 'times';
const SAVED: Saved = Promise.resolve('');

function Body({ a, live, phone }: PageProps) {
  const { day } = a.examVisits;
  const { width } = useWindowDimensions();
  const [local, setLocal] = useState<number | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const picked = live ? live.picked : local;
  const pick = live?.pick ?? setLocal;
  const page = useMemo(() => adaptDay(day), [day]);
  const visit = day.appointments.find((v) => v.application.id === picked) ?? (phone ? undefined : day.appointments[0]);
  const c = useMemo(() => (visit ? adaptCheckIn(visit) : null), [visit]);
  const close = () => setOpen(null);
  const at = day.appointments[0]?.application.appointment;
  const list = <AppointmentsCard page={page} open={c?.id ?? null} onOpen={pick} onDay={live?.day ?? (() => undefined)} onAddTimes={() => setOpen('times')} phone={phone} />;
  const checkIn = c ? (
    <CheckInCard
      c={c}
      phone={phone}
      on={{
        checkIn: (here) => live?.checkIn(c.id, here),
        missed: () => setOpen('missed'),
        original: (key, seen) => live?.original(c.id, key, seen),
        identity: (matched) => live?.identity(c.id, matched),
        sign: () => setOpen('sign'),
        open: (f) => live?.open(c.id, f),
        slip: () => live?.slip(c.id, c.reference),
        verify: () => live?.verify(c.id),
      }}
    />
  ) : null;
  const registration = c ? (
    <RegistrationCard
      key={c.id}
      r={c.registration}
      today={day.today}
      phone={phone}
      on={{
        browse: () => live?.browse(c.id),
        upload: (f) => live?.upload(c.id, f),
        evidence: () => setOpen('evidence'),
        confirm: (f) => live?.confirm(c.id, f) ?? SAVED,
        sent: () => live?.sent(c.id),
        refused: () => setOpen('refused'),
      }}
    />
  ) : null;
  return (
    <ExamFrame me={a.me} phone={phone} here={EXAM_VISITS_TITLE} subtitle={EXAM_VISITS_LINE}>
      {phone ? (
        c ? (
          <View style={s.stack}>
            <View style={s.back}>
              <Button label="Back to the appointments" icon="chevronLeft" variant="ghost" compact onPress={() => pick(null)} />
            </View>
            {checkIn}
            {registration}
          </View>
        ) : (
          list
        )
      ) : (
        <View style={s.columns}>
          <View style={s.list}>{list}</View>
          {width >= THREE_COLUMNS ? (
            <>
              <View style={s.check}>{checkIn}</View>
              <View style={s.register}>{registration}</View>
            </>
          ) : (
            <View style={[s.check, s.stack]}>
              {checkIn}
              {registration}
            </View>
          )}
        </View>
      )}
      {c && open === 'sign' ? <SignSheet c={c} onSave={(f) => live?.sign(c.id, f) ?? SAVED} onClose={close} /> : null}
      {c && open === 'missed' ? <MissedSheet c={c} onSave={() => live?.missed(c.id) ?? SAVED} onClose={close} /> : null}
      {c && open === 'refused' ? <RefusedSheet c={c} onSave={([reason]) => live?.refused(c.id, reason) ?? SAVED} onClose={close} /> : null}
      {c?.registration.evidence && open === 'evidence' ? (
        <Evidence c={c} live={live} onClose={close} />
      ) : null}
      {open === 'times' ? <TimesSheet first={{ location: at?.location ?? '', office: at?.office ?? '' }} today={day.today} onSave={(t) => live?.addTimes(t) ?? SAVED} onClose={close} /> : null}
    </ExamFrame>
  );
}

function Evidence({ c, live, onClose }: { c: ReturnType<typeof adaptCheckIn>; live?: ExamVisitsLive; onClose: () => void }) {
  const { evidence, done } = c.registration;
  if (!evidence) return null;
  return <EvidenceSheet c={c} e={evidence} locked={done.length > 0} onView={() => live?.open(c.id, evidence)} onSave={(d) => live?.evidence(c.id, evidence.id, d) ?? SAVED} onClose={onClose} />;
}

export function ExamVisitsDesk({ a, live }: { a: Admin; live?: ExamVisitsLive }) {
  return <Body a={a} live={live} />;
}

export function ExamVisitsPhone({ a, live }: { a: Admin; live?: ExamVisitsLive }) {
  return <Body a={a} live={live} phone />;
}

const s = StyleSheet.create({
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md },
  list: { flex: 30, minWidth: 0 },
  check: { flex: 39, minWidth: 0 },
  register: { flex: 30, minWidth: 0 },
  back: { alignItems: 'flex-start' },
  stack: { gap: Space.md },
});
