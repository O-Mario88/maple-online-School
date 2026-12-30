/**
 * School admin › Recruitment & transitions (Edwin's School Connect mockup 20, approved 19 Dec 2026): how learners find
 * the school, apply, are offered a place and join it, and the ones to invite, decide or confirm now.
 */
import { type ReactNode, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { Space } from '@/constants/maple';
import { ExamFrame } from '@/features/school/exams/ExamFrame';
import type { Saved } from '@/features/school/exams/form';
import type { AdminMe } from '@/features/school/kit/AdminKit';
import { toast } from '@/lib/toast';
import type { MockData } from '@/mock';

import { adaptRecruitment, type AttachedFile, type RecruitmentInput } from './recruitment';
import { FunnelCard, KpiCard, type Room, TransitionCard, TrendCard } from './RecruitmentCards';
import { ApplicationSheet, EnrolmentSheet, EnrolmentsSheet, InviteSheet } from './RecruitmentSheets';
import { AdmittedCard, ProspectsCard } from './RecruitmentTables';

export const RECRUITMENT_TITLE = 'Recruitment & transitions';

/** The window from which cards sit side by side, and the one under which they are drawn for a phone. */
const WIDE = 1280;
const NARROW = 700;

export interface RecruitmentLive {
  invite: (learners: readonly number[]) => Saved;
  offer: (application: number) => Saved;
  /** Turns down an application, or takes an offer back, with the reason the family is given. */
  decline: (application: number, reason: string) => Saved;
  enrol: (applications: readonly number[]) => Saved;
  /** Opens a file an applicant attached to an application. */
  openFile?: (application: number, file: AttachedFile) => void;
}

const SAVED: Saved = Promise.resolve('');
const SAMPLE: RecruitmentLive = { invite: () => SAVED, offer: () => SAVED, decline: () => SAVED, enrol: () => SAVED };

type Open = { form: 'invite' | 'enrol'; ids: readonly number[] } | { form: 'application'; learner: number };

export function RecruitmentFrame({ me, phone, school, children }: { me: AdminMe; phone?: boolean; school?: string; children: ReactNode }) {
  return (
    <ExamFrame me={me} phone={phone} here={RECRUITMENT_TITLE} subtitle={`${school ? `${school} · ` : ''}School administration · Grow enrolments, convert interest and manage learner transitions.`}>
      {children}
    </ExamFrame>
  );
}

function openedBy(page: ReturnType<typeof adaptRecruitment>, application?: number): Open | null {
  if (!application) return null;
  const waiting = page.prospects.find((p) => p.application === application);
  if (waiting) return { form: 'application', learner: waiting.learner };
  return page.admitted.some((x) => x.id === application) ? { form: 'enrol', ids: [application] } : null;
}

function Body({ a, live = SAMPLE, phone, application }: { a: { me: AdminMe; recruitment: { page: RecruitmentInput } }; live?: RecruitmentLive; phone?: boolean; application?: number }) {
  const page = useMemo(() => adaptRecruitment(a.recruitment.page), [a.recruitment.page]);
  const { width } = useWindowDimensions();
  const room: Room = width < NARROW ? 'phone' : !phone && width >= WIDE ? 'wide' : 'narrow';
  const [chosen, setChosen] = useState<readonly number[]>([]);
  const [joining, setJoining] = useState<readonly number[]>([]);
  // A notice or the Applications list opens one application: to decide on, or, once offered a place, to confirm.
  const [open, setOpen] = useState<Open | null>(() => openedBy(page, application));
  const close = () => setOpen(null);
  // Someone ticked may have applied, been invited or enrolled since.
  const canInvite = chosen.filter((id) => page.prospects.some((p) => p.learner === id && p.action === 'invite'));
  const canJoin = joining.filter((id) => page.admitted.some((x) => x.id === id));
  const invite = (ids: readonly number[]) => (ids.length > 0 ? setOpen({ form: 'invite', ids }) : toast('Tick the learners you want to invite first.'));

  const prospects = <ProspectsCard rows={page.prospects} school={page.school} room={room} ticks={{ on: canInvite, set: setChosen }} onInvite={invite} onReview={(p) => setOpen({ form: 'application', learner: p.learner })} />;
  const admitted = <AdmittedCard rows={page.admitted} room={room} ticks={{ on: canJoin, set: setJoining }} onConfirm={(ids) => setOpen({ form: 'enrol', ids })} />;
  const transition = <TransitionCard t={page.transition} school={page.school} room={room} />;
  const wide = room === 'wide';
  return (
    <RecruitmentFrame me={a.me} phone={phone} school={page.school}>
      <View style={room === 'phone' ? s.stack : s.kpis}>
        {page.kpis.map((k) => (
          <View key={k.key} style={room === 'phone' ? undefined : wide ? s.kpi : s.kpiNarrow}>
            <KpiCard k={k} />
          </View>
        ))}
      </View>
      <View style={wide ? s.columns : s.stack}>
        <View style={wide && s.half}>
          <FunnelCard rows={page.funnel} room={room} />
        </View>
        <View style={wide && s.half}>
          <TrendCard trend={page.trend} room={room} />
        </View>
      </View>
      {prospects}
      <View style={wide ? s.columns : s.stack}>
        <View style={wide && s.admitted}>{admitted}</View>
        <View style={wide && s.transition}>{transition}</View>
      </View>
      <Forms open={open} page={page} live={live} onClose={close} />
    </RecruitmentFrame>
  );
}

function Forms({ open, page, live, onClose }: { open: Open | null; page: ReturnType<typeof adaptRecruitment>; live: RecruitmentLive; onClose: () => void }) {
  if (!open) return null;
  if (open.form === 'invite') {
    const people = page.prospects.filter((p) => open.ids.includes(p.learner));
    return people.length > 0 ? <InviteSheet people={people} school={page.school} onSave={() => live.invite(open.ids)} onClose={onClose} /> : null;
  }
  if (open.form === 'application') {
    const p = page.prospects.find((x) => x.learner === open.learner);
    const id = p?.application;
    return p && id ? <ApplicationSheet p={p} onYes={() => live.offer(id)} onNo={(reason) => live.decline(id, reason)} onClose={onClose} onOpen={live.openFile && ((f) => live.openFile?.(id, f))} /> : null;
  }
  const people = page.admitted.filter((x) => open.ids.includes(x.id));
  if (people.length === 0) return null;
  if (people.length > 1) return <EnrolmentsSheet people={people} school={page.school} onSave={() => live.enrol(open.ids)} onClose={onClose} />;
  const [one] = people;
  return <EnrolmentSheet a={one} school={page.school} onYes={() => live.enrol([one.id])} onNo={(reason) => live.decline(one.id, reason)} onClose={onClose} onOpen={live.openFile && ((f) => live.openFile?.(one.id, f))} />;
}

type Admin = { me: AdminMe; recruitment: Pick<MockData['schoolAdmin']['recruitment'], 'page'> };

export function RecruitmentDesk({ a, live, application }: { a: Admin; live?: RecruitmentLive; application?: number }) {
  return <Body a={a} live={live} application={application} />;
}

export function RecruitmentPhone({ a, live, application }: { a: Admin; live?: RecruitmentLive; application?: number }) {
  return <Body a={a} live={live} application={application} phone />;
}

const s = StyleSheet.create({
  stack: { gap: Space.md },
  columns: { flexDirection: 'row', alignItems: 'stretch', gap: Space.md },
  half: { flex: 1, minWidth: 0 },
  admitted: { flex: 65, minWidth: 0 },
  transition: { flex: 35, minWidth: 0 },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch', gap: Space.md },
  kpi: { flex: 1, minWidth: 0 },
  kpiNarrow: { flexGrow: 1, flexBasis: '30%', minWidth: 0 },
});
