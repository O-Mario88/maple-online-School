/**
 * School admin › Exam centre setup (Edwin's School Connect mockup 15, approved 19 Dec 2026): the centre, its window,
 * rooms, sitting centres, documents, the board's charges and the inspection dates, sent to Maple for verification.
 */
import { type Href, router } from 'expo-router';
import { type ReactNode, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Tap } from '@/components/ui';
import { Maple, Space, TypeScale } from '@/constants/maple';
import { Card, IconTile, Pill } from '@/features/portal/PortalParts';
import { AdminDesk, type AdminMe, AdminPhone, PageHead } from '@/features/school/kit/AdminKit';
import type { MockData } from '@/mock';

import { adaptExamCentre, type CentreDocument, type CentreVenue, type CentreVisit, type ExamCentreInput, type ExamCentrePage } from './examCentre';
import { CapacityCard, type CardActions, ChargesCard, DocumentsCard, ScheduleCard, VenuesCard, WindowCard } from './ExamCentreCards';
import { type OfferForm, OfferSheet, type Saved, type VenueForm, VenueSheet, VisitSheet } from './ExamCentreSheets';

export const EXAM_CENTRE_TITLE = 'Exam centre setup';

export interface ExamCentreLive {
  choose: (exam: string, year?: number) => void;
  saveOffer: (v: OfferForm) => Saved;
  saveVenue: (venue: CentreVenue | null, v: VenueForm) => Saved;
  saveVisit: (visit: CentreVisit, v: { day: string; time: string }) => Saved;
  upload: (d: CentreDocument) => void;
  view: (d: CentreDocument) => void;
  download: (d: CentreDocument) => void;
  submit: () => Promise<void>;
}

interface PageProps {
  a: { me: AdminMe; examCentre: ExamCentreInput };
  live?: ExamCentreLive;
}

function Crumbs() {
  return (
    <View style={s.crumbs}>
      <Tap label="Home" onPress={() => router.push('/' as Href)} style={s.crumb} hoverStyle={s.hover}>
        <Icon name="home" size={18} color={Maple.navy} />
        <Text style={s.small}>School administration</Text>
      </Tap>
      <Icon name="chevronRight" size={14} color={Maple.muted} />
      <Text style={s.here}>{EXAM_CENTRE_TITLE}</Text>
    </View>
  );
}

const subtitle = (board: string) => `Configure and verify your ${board ? `${board} ` : ''}exam centre details, capacity, documents, charges and schedules for the current window.`;

/** The page's frame with its heading, around the page or what is said while there is none. */
export function ExamCentreFrame({ me, phone, board = '', children }: { me: AdminMe; phone?: boolean; board?: string; children: ReactNode }) {
  if (phone)
    return (
      <AdminPhone me={me}>
        <PageHead title={EXAM_CENTRE_TITLE} subtitle={subtitle(board)} phone />
        {children}
      </AdminPhone>
    );
  return (
    <AdminDesk me={me} search="Search students, staff or pages..." active="Admissions">
      <View style={s.page}>
        <Crumbs />
        <PageHead title={EXAM_CENTRE_TITLE} subtitle={subtitle(board)} />
        {children}
      </View>
    </AdminDesk>
  );
}

function CentreBar({ page, phone }: { page: ExamCentrePage; phone?: boolean }) {
  const cell = phone ? s.cellPhone : s.cell;
  return (
    <Card style={[s.bar, phone && s.barPhone]}>
      <View style={s.centre}>
        <IconTile icon="school" tone="blue" size={phone ? 52 : 68} iconSize={phone ? 28 : 38} />
        <View style={s.fill}>
          <Text style={s.name}>{page.name}</Text>
          <Text style={s.small}>{page.facts.join('  |  ')}</Text>
        </View>
      </View>
      <View style={[cell, s.verification]}>
        <Icon name="award" size={34} color={page.verified ? Maple.success : Maple.muted} />
        <View style={s.gap}>
          <Text style={s.strong}>Centre verification</Text>
          <Pill label={page.badge} tone={page.verified ? 'green' : 'orange'} icon={page.verified ? 'check' : 'clock'} />
        </View>
      </View>
      <View style={cell}>
        <Text style={s.small}>Examination</Text>
        <Text style={s.fact}>{page.exam}</Text>
      </View>
      <View style={cell}>
        <Text style={s.small}>Exam window</Text>
        <Text style={s.fact}>{page.window || 'None open'}</Text>
      </View>
    </Card>
  );
}

function ReadyBar({ page, phone, onSubmit }: { page: ExamCentrePage; phone?: boolean; onSubmit: () => Promise<void> }) {
  const good = page.ready.tone === 'good';
  return (
    <Card style={[s.ready, phone && s.barPhone]}>
      <View style={s.centre}>
        <Icon name={good ? 'check' : 'clock'} size={34} color={good ? Maple.success : Maple.warning} />
        <View style={s.fill} accessibilityLiveRegion="polite">
          <Text style={s.strong}>{page.ready.title}</Text>
          <Text style={s.small}>{page.ready.line}</Text>
        </View>
      </View>
      <Button label="Submit changes for verification" icon="send" size="large" block={phone} disabled={!page.ready.canSend} busyLabel="Sending" onPress={onSubmit} />
    </Card>
  );
}

type Open = { form: 'offer' } | { form: 'venue'; venue: CentreVenue | null } | { form: 'visit'; visit: CentreVisit };

const SAVED: Saved = Promise.resolve('');
const nothing = () => undefined;

function Body({ a, live, phone }: PageProps & { phone?: boolean }) {
  const page = useMemo(() => adaptExamCentre(a.examCentre), [a.examCentre]);
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);
  const on: CardActions = {
    choose: live?.choose ?? nothing,
    editOffer: () => setOpen({ form: 'offer' }),
    addVenue: () => setOpen({ form: 'venue', venue: null }),
    editVenue: (venue) => setOpen({ form: 'venue', venue }),
    editVisit: (visit) => setOpen({ form: 'visit', visit }),
    upload: live?.upload ?? nothing,
    view: live?.view ?? nothing,
    download: live?.download ?? nothing,
  };
  const card = { page, on, phone };
  return (
    <ExamCentreFrame me={a.me} phone={phone} board={page.board}>
      <CentreBar page={page} phone={phone} />
      <View style={phone ? s.stack : s.columns}>
        <View style={phone ? s.stack : s.left}>
          <WindowCard {...card} />
          <CapacityCard {...card} />
          <VenuesCard {...card} />
        </View>
        <View style={phone ? s.stack : s.right}>
          <DocumentsCard {...card} />
          <View style={phone ? s.stack : s.columns}>
            <View style={phone ? undefined : s.half}>
              <ChargesCard {...card} />
            </View>
            <View style={phone ? undefined : s.half}>
              <ScheduleCard {...card} />
            </View>
          </View>
        </View>
      </View>
      <ReadyBar page={page} phone={phone} onSubmit={live?.submit ?? (() => Promise.resolve())} />
      {open?.form === 'offer' ? <OfferSheet page={page} onSave={(v) => live?.saveOffer(v) ?? SAVED} onClose={close} /> : null}
      {open?.form === 'venue' ? <VenueSheet venue={open.venue} hasMain={page.hasMain} onSave={(v) => live?.saveVenue(open.venue, v) ?? SAVED} onClose={close} /> : null}
      {open?.form === 'visit' ? <VisitSheet visit={open.visit} boardDeadline={page.boardDeadline} onSave={(v) => live?.saveVisit(open.visit, v) ?? SAVED} onClose={close} /> : null}
    </ExamCentreFrame>
  );
}

type Admin = Pick<MockData['schoolAdmin'], 'examCentre'> & { me: AdminMe };

export function ExamCentreDesk({ a, live }: { a: Admin; live?: ExamCentreLive }) {
  return <Body a={a} live={live} />;
}

export function ExamCentrePhone({ a, live }: { a: Admin; live?: ExamCentreLive }) {
  return <Body a={a} live={live} phone />;
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  page: { gap: Space.md },
  gap: { gap: Space.xs, alignItems: 'flex-start' },
  stack: { gap: Space.md },
  crumbs: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  crumb: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 32 },
  hover: { backgroundColor: Maple.blueSoft },
  small: { ...TypeScale.bodySecondary, color: Maple.body },
  here: { ...TypeScale.button, color: Maple.navy },
  bar: { flexDirection: 'row', alignItems: 'center', gap: Space.lg, padding: Space.lg },
  barPhone: { flexDirection: 'column', alignItems: 'stretch', gap: Space.md, padding: Space.md },
  centre: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: Space.md },
  cell: { gap: Space.xs, paddingLeft: Space.lg, borderLeftWidth: 1, borderLeftColor: Maple.border },
  cellPhone: { gap: Space.xs, paddingTop: Space.md, borderTopWidth: 1, borderTopColor: Maple.border },
  verification: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  name: { ...TypeScale.sectionTitle, color: Maple.navy },
  strong: { ...TypeScale.cardTitle, color: Maple.navy },
  fact: { ...TypeScale.cardTitle, color: Maple.navy },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md },
  left: { flex: 45, minWidth: 0, gap: Space.md },
  right: { flex: 55, minWidth: 0, gap: Space.md },
  half: { flex: 1, minWidth: 0 },
  ready: { flexDirection: 'row', alignItems: 'center', gap: Space.lg, padding: Space.lg },
});
