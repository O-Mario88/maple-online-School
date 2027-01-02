/**
 * School admin › Academic Structure (Edwin's design of 23 Dec 2026): campuses, academic years, terms, grade streams,
 * the subject matrix, grading scales and competency frameworks on one page, for the school's leaders.
 */
import { type ReactNode, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui';
import { Maple, Space, TypeScale } from '@/constants/maple';
import { Card } from '@/features/portal/PortalParts';
import { AdminDesk, type AdminMe, AdminPhone, MenuRow, PageHead, SelectBox } from '@/features/school/kit/AdminKit';
import { FormSheet } from '@/features/shared/FormSheet';
import { toast } from '@/lib/toast';
import { useWindowDimensions } from '@/lib/window-size';
import type { MockData } from '@/mock';

import type { Leadership, LeadershipActions } from './leadership';
import { useSampleStructure } from './sample';
import { type LevelChoice, startLevel, type Structure, type StructureLive, type TabKey, TABS, TEMPLATE_ROW, tiles as tilesOf, type Unit, UNITS } from './structure';
import { CloseTermBox } from './CloseTermBox';
import { MoveUpBox } from './MoveUpBox';
import { CampusForm, StreamForm, TermForm, YearForm } from './StructureForms';
import { FrameworkForm, ScaleForm } from './StructureGradingForms';
import { ClassSheet, StructureLeadership } from './StructureLeadership';
import { StructureMatrix } from './StructureMatrix';
import { Tiles, TabRow } from './StructureParts';
import { CalendarCard, GradingCard } from './StructureRail';
import { SubjectClassBox } from './SubjectClassBox';
import { SubjectForm } from './StructureSubjectForm';
import { CalendarTab, CompetenciesTab, OverviewTab, ScalesTab, StreamsTab } from './StructureTabs';
import { undecided } from './year-move';

export const STRUCTURE_TITLE = 'Academic Structure';
const SEARCH = 'Search campuses, streams, subjects, grading scales…';
const WIDE = 1280;
/** The right-hand cards grow no wider than this, so the matrix beside them keeps its last column on a laptop. */
const RAIL_MAX = 360;
const NARROW = 700;
const YEAR = 'Academic Year: ';
const FORMS = { campus: CampusForm, year: YearForm, term: TermForm, stream: StreamForm, scale: ScaleForm, framework: FrameworkForm } as const;

/** The page's subtitle names the school's own curriculum, never another country's. */
export function structureSubtitle(authority: string): string {
  return `Configure campuses, academic years, terms, grade streams, ${authority || 'curriculum'} subject matrices, grading scales, and competencies.`;
}

interface FrameProps {
  me: AdminMe;
  phone?: boolean;
  /** The school and its main campus, beside the bell. */
  place?: string;
  subtitle: string;
  right?: ReactNode;
  children: ReactNode;
}

export function StructureFrame({ me, phone, place, subtitle, right, children }: FrameProps) {
  const { width } = useWindowDimensions();
  if (phone)
    return (
      <AdminPhone me={me}>
        <PageHead title={STRUCTURE_TITLE} subtitle={subtitle} phone />
        {right ? <View style={width < NARROW ? st.under : st.underRow}>{right}</View> : null}
        {children}
      </AdminPhone>
    );
  return (
    <AdminDesk me={me} search={SEARCH} active={STRUCTURE_TITLE} place={place}>
      <View style={st.page}>
        <Text style={st.crumbs}>
          Academics <Text aria-hidden style={st.slash}>/</Text> {STRUCTURE_TITLE}
        </Text>
        <PageHead title={STRUCTURE_TITLE} subtitle={subtitle} right={right} />
        {children}
      </View>
    </AdminDesk>
  );
}

interface BodyProps {
  me: AdminMe;
  s: Structure;
  live: StructureLive;
  phone?: boolean;
  /** The leadership parts under the structure: curriculum delivery, the intelligence centre and the programmes. */
  leadership?: Leadership;
  actions?: LeadershipActions;
  /** The sheets a part's controls open in a build that has its own. */
  sheets?: ReactNode;
  /** Promotion's buttons in the calendar card, in a build that keeps promotion. */
  promotion?: ReactNode;
  /** A notice sent the Headteacher here to decide who moves up: the box is open until they close it. */
  deciding?: boolean;
  onDecided?: () => void;
}

type Open = { unit: Unit; id: number } | { subject: number } | { subjectClass: number } | 'menu' | 'closing' | 'moving' | null;

export function StructureBody({ me, s, live, phone, leadership, actions, sheets, promotion, deciding, onDecided }: BodyProps) {
  const { width } = useWindowDimensions();
  const room = width < NARROW ? 'phone' : !phone && width >= WIDE ? 'wide' : 'narrow';
  const today = useMemo(() => new Date(), []);
  const tiles = useMemo(() => tilesOf(s), [s]);
  const [tab, setTab] = useState<TabKey>('matrix');
  const [level, setLevel] = useState<LevelChoice>(() => startLevel(s));
  const [open, setOpen] = useState<Open>(null);
  const [inspecting, setInspecting] = useState(0);
  const close = () => setOpen(null);
  // A class's delivery opens in the build's own sheet where it has one, and in the page's read-only one otherwise.
  const openClass = actions?.openClass ?? setInspecting;
  const delivery = leadership?.delivery;
  const forms: StructureLive = delivery
    ? {
        ...live,
        inspectDelivery: (stream) => {
          setOpen(null);
          openClass(stream);
        },
      }
    : live;
  const openUnit = (unit: Unit, id: number) => setOpen({ unit, id });
  const importTemplate = () => {
    close();
    live.importTemplate().then(toast, () => toast('Could not import the template. Please try again.'));
  };
  const years = s.years.map((y) => `${YEAR}${y.name}`);
  const shown = s.years.find((y) => y.id === s.year);
  const mainCampus = s.campuses.find((c) => c.is_main)?.name;
  const right = (
    <>
      <Button label="Export Structure" icon="uploadTray" variant="secondary" block={room === 'phone'} busy={live.exporting} onPress={live.exportSheet} />
      {years.length ? <SelectBox value={`${YEAR}${shown?.name ?? ''}`} options={years} onChange={(v) => live.chooseYear(s.years.find((y) => `${YEAR}${y.name}` === v)?.id ?? s.year)} width={room === 'phone' ? undefined : 200} /> : null}
      <Button label="Add Academic Unit" icon="plus" block={room === 'phone'} onPress={() => setOpen('menu')} />
    </>
  );
  const unit = open && typeof open === 'object' && 'unit' in open ? open : null;
  const subject = open && typeof open === 'object' && 'subject' in open ? open.subject : null;
  const subjectClass = open && typeof open === 'object' && 'subjectClass' in open ? open.subjectClass : null;
  const Form = unit ? FORMS[unit.unit] : null;
  const running = s.terms.find((t) => t.status === 'active');
  const named = unit ? UNITS.find((u) => u.key === unit.unit)?.label : '';
  return (
    <StructureFrame me={me} phone={phone} place={mainCampus ? `${s.school.name} · ${mainCampus}` : s.school.name} subtitle={structureSubtitle(s.school.authority)} right={right}>
      <Tiles tiles={tiles} tab={tab} onOpen={(t) => setTab(t.tab)} columns={room === 'wide' ? 7 : room === 'narrow' ? 4 : 2} />
      <View style={room === 'wide' ? st.columns : st.stack}>
        <Card style={[st.card, room === 'wide' && st.main]}>
          <Text style={st.cardTitle} accessibilityRole="header">
            {TABS.find((t) => t.key === tab)?.title}
          </Text>
          <TabRow tab={tab} onTab={setTab} />
          {tab === 'overview' ? <OverviewTab s={s} /> : null}
          {tab === 'calendar' ? <CalendarTab s={s} onOpen={openUnit} today={today} /> : null}
          {tab === 'streams' ? <StreamsTab s={s} onOpen={openUnit} onSubjectClass={(id) => setOpen({ subjectClass: id })} phone={room === 'phone'} /> : null}
          {tab === 'matrix' ? <StructureMatrix s={s} level={level} onLevel={setLevel} onMap={() => setOpen({ subject: 0 })} onSubject={(id) => setOpen({ subject: id })} phone={room === 'phone'} /> : null}
          {tab === 'scales' ? <ScalesTab s={s} onOpen={openUnit} /> : null}
          {tab === 'competencies' ? <CompetenciesTab s={s} onOpen={openUnit} /> : null}
        </Card>
        <View style={[st.rail, room === 'wide' && st.side]}>
          <CalendarCard s={s} today={today} onCloseTerm={() => setOpen('closing')} moving={live.yearMove} onMoveUp={() => setOpen('moving')}>
            {promotion}
          </CalendarCard>
          <GradingCard s={s} level={level} />
        </View>
      </View>
      {leadership ? <StructureLeadership data={leadership} actions={{ ...actions, openClass }} wide={room === 'wide'} /> : null}
      {delivery ? <ClassSheet d={delivery} id={inspecting} onClose={() => setInspecting(0)} /> : null}
      {sheets}
      <FormSheet visible={open === 'menu'} title="Add Academic Unit" onClose={close}>
        {UNITS.map((u) => (
          <MenuRow key={u.key} icon={u.icon} tone="blue" title={u.label} body={u.body} onPress={() => openUnit(u.key, 0)} />
        ))}
        <MenuRow icon="download" tone="green" title={TEMPLATE_ROW.label} body={TEMPLATE_ROW.body} onPress={importTemplate} />
      </FormSheet>
      <FormSheet visible={unit !== null} title={unit ? `${unit.id ? 'Edit' : 'Add'} ${named}` : ''} onClose={close}>
        {unit && Form ? <Form key={`${unit.unit}-${unit.id}`} s={s} id={unit.id} live={forms} onClose={close} /> : null}
      </FormSheet>
      <FormSheet visible={subject !== null} title={subject ? 'Subject' : 'Map Subject'} onClose={close}>
        {subject !== null ? <SubjectForm key={subject} s={s} level={level} id={subject} live={live} onClose={close} /> : null}
      </FormSheet>
      {subjectClass !== null ? <SubjectClassBox key={subjectClass} s={s} id={subjectClass} live={live} onClose={close} /> : null}
      {live.yearMove && (open === 'moving' || (deciding && open === null && undecided(live.yearMove) > 0)) ? (
        <MoveUpBox
          year={live.yearMove}
          live={live}
          onClose={() => {
            close();
            onDecided?.();
          }}
        />
      ) : null}
      {open === 'closing' && running ? <CloseTermBox s={s} term={running} live={live} onClose={close} /> : null}
    </StructureFrame>
  );
}

type Admin = Pick<MockData['schoolAdmin'], 'structure' | 'structureRosters' | 'structureLeadership'> & { me: AdminMe };

function Sample({ a, phone }: { a: Admin; phone?: boolean }) {
  const { s, live } = useSampleStructure(a.structure, a.structureRosters);
  return <StructureBody me={a.me} s={s} live={live} phone={phone} leadership={a.structureLeadership} />;
}

export function StructureDesk({ a }: { a: Admin }) {
  return <Sample a={a} />;
}

export function StructurePhone({ a }: { a: Admin }) {
  return <Sample a={a} phone />;
}

const st = StyleSheet.create({
  page: { gap: Space.md },
  under: { gap: Space.sm },
  underRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.sm },
  crumbs: { ...TypeScale.bodySecondary, color: Maple.secondary },
  slash: { color: Maple.faint },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md },
  stack: { gap: Space.md },
  main: { flex: 68, minWidth: 0 },
  side: { flex: 32, minWidth: 0, maxWidth: RAIL_MAX },
  rail: { gap: Space.md },
  card: { padding: Space.lg, gap: Space.md },
  cardTitle: { ...TypeScale.sectionTitle, fontSize: 18, lineHeight: 26, color: Maple.navy },
});
