/**
 * Schedule In-Person Verification (Edwin's School Connect mockup 12, approved 19 Dec 2026): the days and times the
 * exam centre sees candidates, the visit they add up to, what to bring, where it is, and the separate venue of the
 * examination itself. The design build draws the sample; the real page passes its actions (LiveVisit).
 */
import { type ReactNode, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, ErrorText, Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { L } from '@/features/learner/frame/LightFrame';
import { PAGE_TITLE } from '@/lib/fonts/type';
import type { IconName } from '@/lib/icons';

import { VenueMap } from '../apply/VenueMap';
import { bookingProblem, longDate, monthGrid, type VisitPageData, type VisitTime } from './visit';
import { VisitFrame } from './VisitFrame';

/** What the real page does when a control is pressed; the design build leaves them out. */
export interface VisitLive {
  onConfirm?: (slot: number) => void;
  onCancel?: () => void;
  confirming?: boolean;
  error?: string;
}

interface Props {
  page: VisitPageData;
  live?: VisitLive;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MAP_HEIGHT = 200;

function Panel({ title, children, style, flush }: { title: string; children: ReactNode; style?: object; flush?: boolean }) {
  return (
    <View style={[s.panel, style]}>
      <View style={s.bar}>
        <Text style={s.barText} accessibilityRole="header">
          {title}
        </Text>
      </View>
      <View style={flush ? undefined : s.body}>{children}</View>
    </View>
  );
}

function Fact({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  return (
    <View style={s.fact}>
      <Icon name={icon} size={34} color={L.ink} />
      <View style={s.shrink}>
        <Text style={s.small}>{label}</Text>
        <Text style={s.strong}>{value}</Text>
      </View>
    </View>
  );
}

function Strip({ page, phone }: { page: VisitPageData; phone?: boolean }) {
  return (
    <View style={[s.strip, phone && s.stack]}>
      <Fact icon="person" label="Candidate" value={page.candidate} />
      {phone ? null : <View style={s.divider} />}
      <Fact icon="idCard" label="Application Reference" value={page.reference} />
      {phone ? null : <View style={s.divider} />}
      <Fact icon="cap" label="Exam" value={page.exam} />
      <View style={s.pill}>
        <Text style={s.pillText}>
          Registration: <Text style={s.bold}>In Verification</Text>
        </Text>
      </View>
    </View>
  );
}

function Turn({ to, onPress }: { to: 'previous' | 'next'; onPress?: () => void }) {
  return (
    <Tap label={`${to === 'next' ? 'Next' : 'Previous'} month`} disabled={!onPress} onPress={() => onPress?.()} style={[s.turn, !onPress && s.off]} hoverStyle={s.hover}>
      <Icon name={to === 'next' ? 'chevronRight' : 'chevronLeft'} size={20} color={L.navy} />
    </Tap>
  );
}

function Day({ day, date, times, on, onPress }: { day: number; date: string; times?: VisitTime[]; on: boolean; onPress: () => void }) {
  if (!times) return <Text style={s.day}>{day}</Text>;
  const open = times.some((t) => t.open);
  return (
    <Tap label={`${longDate(date)}${open ? '' : ', full'}`} selected={on} disabled={!open} onPress={onPress} style={[s.dayTap, open && s.dayOpen, on && s.dayOn]} hoverStyle={on ? undefined : s.dayHover}>
      <Text style={[s.day, !open && s.dayFull, on && s.dayTextOn]}>{day}</Text>
    </Tap>
  );
}

function Calendar({ page, day, onDay }: { page: VisitPageData; day: string | null; onDay: (key: string) => void }) {
  const [at, setAt] = useState(() => Math.max(0, day ? page.months.indexOf(day.slice(0, 7)) : 0));
  if (page.months.length === 0) return <Text style={s.td}>The school has not set any visit times yet. Look again soon.</Text>;
  const month = monthGrid(page.months[at]);
  return (
    <>
      <View style={s.month}>
        <Turn to="previous" onPress={at > 0 ? () => setAt(at - 1) : undefined} />
        <Text style={s.monthText} accessibilityLiveRegion="polite">
          {month.title}
        </Text>
        <Turn to="next" onPress={at < page.months.length - 1 ? () => setAt(at + 1) : undefined} />
      </View>
      <View style={s.week}>
        {WEEKDAYS.map((d) => (
          <Text key={d} style={[s.cell, s.weekday]}>
            {d}
          </Text>
        ))}
      </View>
      <View style={s.grid}>
        {month.weeks.map((week, w) => (
          <View key={w} style={[s.week, w > 0 && s.weekLine]}>
            {week.map((d, i) => (
              <View key={d?.key ?? `blank-${i}`} style={[s.cell, s.dayCell, i > 0 && s.cellLine]}>
                {d ? <Day day={d.day} date={d.key} times={page.days[d.key]} on={d.key === day} onPress={() => onDay(d.key)} /> : null}
              </View>
            ))}
          </View>
        ))}
      </View>
    </>
  );
}

function Times({ times, slot, onSlot, phone }: { times: VisitTime[]; slot: number | null; onSlot: (id: number) => void; phone?: boolean }) {
  if (times.length === 0) return <Text style={s.td}>Choose a date first.</Text>;
  return (
    <View style={s.times} accessibilityRole="radiogroup" accessibilityLabel="Time slots">
      {times.map((t) => {
        const on = t.id === slot;
        return (
          <View key={t.id} style={phone ? s.timeCellPhone : s.timeCell}>
            <Tap role="radio" label={`${t.label}${t.open ? '' : ', full'}`} checked={on} disabled={!t.open} onPress={() => onSlot(t.id)} style={[s.time, on && s.timeOn, !t.open && s.off]} hoverStyle={on ? undefined : s.hover}>
              {on ? <Icon name="tick" size={18} color={Maple.white} /> : null}
              <Text style={[s.timeText, on && s.timeTextOn]}>{t.open ? t.label : `${t.label} · Full`}</Text>
            </Tap>
          </View>
        );
      })}
    </View>
  );
}

function Detail({ icon, label, first, children }: { icon: IconName; label: string; first?: boolean; children: ReactNode }) {
  return (
    <View style={[s.detail, !first && s.topLine]}>
      <Icon name={icon} size={26} color={L.ink} />
      <Text style={[s.td, s.bold, s.detailLabel]}>{label}</Text>
      <View style={s.detailValue}>{children}</View>
    </View>
  );
}

function Bring({ icon, title, first, children }: { icon: IconName; title: string; first?: boolean; children: ReactNode }) {
  return (
    <View style={[s.bring, !first && s.topLine]}>
      <Icon name={icon} size={32} color={L.ink} />
      <View style={s.flex}>
        <Text style={[s.td, s.bold]}>{title}</Text>
        <Text style={s.small}>{children}</Text>
      </View>
    </View>
  );
}

function Sitting({ sitting, phone }: { sitting: NonNullable<VisitPageData['sitting']>; phone?: boolean }) {
  return (
    <View style={[s.sitting, phone && s.stack]}>
      <View style={[s.fact, !phone && s.sittingName]}>
        <Icon name="chair" size={36} color={L.ink} />
        <View style={s.shrink}>
          <Text style={s.sittingTitle}>Exam Sitting Venue (Separate)</Text>
          <Text style={s.strong}>{sitting.name}</Text>
        </View>
      </View>
      {phone ? null : <View style={s.divider} />}
      <Text style={[s.small, !phone && s.flex]}>{sitting.note}</Text>
    </View>
  );
}

function Actions({ page, slot, live, phone }: Props & { slot: number | null; phone?: boolean }) {
  // The design build shows the page as drawn; the real one says what is still to choose.
  const problem = live ? bookingProblem(page, slot) : '';
  return (
    <View style={s.gap}>
      {live?.error ? <ErrorText message={live.error} /> : null}
      {problem ? <Text style={[s.small, !phone && s.right]}>{problem}</Text> : null}
      <View style={[s.actions, phone && s.actionsPhone]}>
        <Button label="Cancel" variant="secondary" size="large" block={phone} onPress={() => live?.onCancel?.()} />
        <Button
          label="Confirm Appointment"
          icon="tick"
          size="large"
          block={phone}
          disabled={!!problem}
          busy={live?.confirming}
          busyLabel="Booking…"
          onPress={() => {
            if (slot !== null) live?.onConfirm?.(slot);
          }}
        />
      </View>
    </View>
  );
}

function VisitPage({ page, live, phone }: Props & { phone?: boolean }) {
  const [day, setDay] = useState(page.chosenDay);
  const [slot, setSlot] = useState(page.chosenSlot);
  const times = day ? (page.days[day] ?? []) : [];
  const time = times.find((t) => t.id === slot);
  const choose = (key: string) => {
    setDay(key);
    setSlot(page.days[key]?.some((t) => t.id === page.chosenSlot) ? page.chosenSlot : null);
  };
  return (
    <VisitFrame phone={phone}>
      <View style={s.page}>
        <View style={s.head}>
          <Icon name="calendar" size={phone ? 36 : 56} color={L.ink} />
          <View style={s.flex}>
            <Text style={[s.title, phone && s.titlePhone]} {...PAGE_TITLE}>
              Schedule In-Person Verification
            </Text>
            <Text style={s.lead}>Book an appointment to complete in-person verification for your National Exam Registration {page.year}.</Text>
          </View>
        </View>
        <Strip page={page} phone={phone} />
        <View style={[s.columns, phone && s.columnsPhone]}>
          <View style={[s.gap, !phone && s.left]}>
            <Panel title="1. Choose Appointment Date">
              <Calendar page={page} day={day} onDay={choose} />
            </Panel>
            <Panel title="2. Choose a Time Slot">
              <Times times={times} slot={slot} onSlot={setSlot} phone={phone} />
            </Panel>
          </View>
          <View style={[s.gap, !phone && s.rightCol]}>
            <Panel title="Appointment Details">
              <Detail icon="calendar" label="Date" first>
                <Text style={s.td}>{day ? longDate(day) : 'Not chosen yet'}</Text>
              </Detail>
              <Detail icon="clock" label="Time">
                <Text style={s.td}>{time ? `${time.label} (${time.minutes} minutes)` : 'Not chosen yet'}</Text>
              </Detail>
              <Detail icon="pin" label="Verification Location">
                <Text style={[s.td, s.bold]}>{page.place.name}</Text>
                <Text style={s.small}>{page.place.line}</Text>
              </Detail>
            </Panel>
            <View style={[s.pair, phone && s.columnsPhone]}>
              <Panel title="What to Bring" style={phone ? undefined : s.half}>
                <Bring icon="idCard" title="Original Identification (ID)" first>
                  Bring your original, valid and unexpired ID (e.g., National ID, Passport or Student ID).
                </Bring>
                <Bring icon="doc" title="Application Reference">
                  Your application reference: <Text style={s.bold}>{page.reference}</Text> (printed or on your phone).
                </Bring>
              </Panel>
              <Panel title="Location Map" style={phone ? undefined : s.half} flush>
                <VenueMap venues={page.map} title={page.place.name} height={MAP_HEIGHT} />
              </Panel>
            </View>
            {page.sitting ? <Sitting sitting={page.sitting} phone={phone} /> : null}
            <Actions page={page} slot={slot} live={live} phone={phone} />
          </View>
        </View>
      </View>
    </VisitFrame>
  );
}

export const VisitDesk = (props: Props) => <VisitPage {...props} />;
export const VisitPhone = (props: Props) => <VisitPage {...props} phone />;

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  bold: { fontWeight: '700' },
  off: { opacity: 0.5 },
  hover: { backgroundColor: Maple.blueSelected },
  gap: { gap: Space.md },
  stack: { flexDirection: 'column', alignItems: 'stretch' },
  page: { gap: Space.md, marginBottom: Space.lg },
  head: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  title: { ...TypeScale.displayTitle, color: L.navy },
  titlePhone: { ...TypeScale.pageTitle },
  lead: { ...TypeScale.lead, color: L.body },
  strip: { flexDirection: 'row', alignItems: 'center', gap: Space.lg, backgroundColor: L.white, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.panel, padding: Space.md },
  fact: { flexDirection: 'row', alignItems: 'center', gap: Space.md, flexGrow: 1, flexShrink: 1 },
  divider: { width: 1, alignSelf: 'stretch', backgroundColor: Maple.borderStrong },
  pill: { backgroundColor: Maple.blueSelected, borderRadius: Radii.control, paddingHorizontal: Space.md, paddingVertical: Space.sm, alignSelf: 'center' },
  pillText: { ...TypeScale.label, color: L.navy },
  strong: { ...TypeScale.sectionTitle, color: L.navy },
  small: { ...TypeScale.bodySecondary, color: L.body },
  td: { ...TypeScale.body, color: L.navy },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md },
  columnsPhone: { flexDirection: 'column', alignItems: 'stretch' },
  left: { flex: 2, minWidth: 0 },
  rightCol: { flex: 3, minWidth: 0 },
  pair: { flexDirection: 'row', alignItems: 'stretch', gap: Space.md },
  half: { flex: 1, minWidth: 0 },
  panel: { backgroundColor: L.white, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.panel, overflow: 'hidden' },
  bar: { backgroundColor: L.navy, paddingHorizontal: Space.md, paddingVertical: Space.xs },
  barText: { ...TypeScale.sectionTitle, color: Maple.white },
  body: { padding: Space.md },
  month: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Space.sm },
  monthText: { ...TypeScale.sectionTitle, color: L.navy },
  turn: { width: 44, height: 44, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.blueSoft, alignItems: 'center', justifyContent: 'center' },
  week: { flexDirection: 'row' },
  weekLine: { borderTopWidth: 1, borderTopColor: Maple.border },
  cell: { flex: 1, minWidth: 0 },
  cellLine: { borderLeftWidth: 1, borderLeftColor: Maple.border },
  weekday: { ...TypeScale.label, color: L.body, textAlign: 'center', paddingVertical: Space.sm },
  grid: { borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control },
  dayCell: { height: 48, padding: 3, alignItems: 'stretch', justifyContent: 'center' },
  dayTap: { flex: 1, borderRadius: Radii.control, alignItems: 'center', justifyContent: 'center' },
  dayOpen: { backgroundColor: Maple.blueSoft, borderWidth: 1, borderColor: Maple.blueSelected },
  dayOn: { backgroundColor: L.navy, borderColor: L.navy },
  dayHover: { backgroundColor: Maple.blueSelected },
  day: { ...TypeScale.body, color: L.navy, textAlign: 'center' },
  dayFull: { color: L.muted, textDecorationLine: 'line-through' },
  dayTextOn: { color: Maple.white, fontWeight: '700' },
  times: { flexDirection: 'row', flexWrap: 'wrap', margin: -Space.xs },
  timeCell: { width: '33.333%', padding: Space.xs },
  timeCellPhone: { width: '50%', padding: Space.xs },
  time: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.xs, minHeight: 44, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: L.white },
  timeOn: { backgroundColor: L.navy, borderColor: L.navy },
  timeText: { ...TypeScale.label, fontWeight: '600', color: L.navy },
  timeTextOn: { color: Maple.white, fontWeight: '700' },
  topLine: { borderTopWidth: 1, borderTopColor: Maple.border },
  detail: { flexDirection: 'row', alignItems: 'center', gap: Space.md, paddingVertical: Space.sm },
  detailLabel: { flex: 2 },
  detailValue: { flex: 4, minWidth: 0 },
  bring: { flexDirection: 'row', alignItems: 'center', gap: Space.md, paddingVertical: Space.sm },
  sitting: { flexDirection: 'row', alignItems: 'center', gap: Space.md, padding: Space.md, borderRadius: Radii.panel, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.blueSoft },
  sittingName: { flexGrow: 0, flexShrink: 0 },
  sittingTitle: { ...TypeScale.body, fontWeight: '700', color: Maple.blueText },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Space.md },
  actionsPhone: { flexDirection: 'column-reverse' },
  right: { textAlign: 'right' },
});
