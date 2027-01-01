/**
 * Registration Confirmed (Edwin's School Connect mockup 14, approved 19 Dec 2026): the candidate with the number the
 * board gave them, the evidence, where they registered and where they sit, their papers, and an optional invitation to
 * apply to the school. The design build draws the sample; the real page passes its actions (LiveConfirmed).
 */
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image, type Picture } from '@/components/picture';
import { Button, ErrorText, Tap, usePageTitle } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { L } from '@/features/learner/frame/LightFrame';
import { PAGE_TITLE } from '@/lib/fonts/type';
import type { IconName } from '@/lib/icons';

import { VenueMap } from '../apply/VenueMap';
import { UgandaFlag } from '../UgandaFlag';
import { VisitFrame } from '../visit/VisitFrame';
import type { ConfirmedPage, Place } from './confirmed';

/** What the real page does when a control is pressed; the design build leaves them out. */
export interface ConfirmedLive {
  onHome?: () => void;
  onDownload?: () => void;
  /** Left out when Maple doesn't know where the sitting centre is. */
  onDirections?: () => void;
  onApply?: () => void;
  onSchool?: () => void;
  downloading?: boolean;
  error?: string;
}

interface Props {
  page: ConfirmedPage;
  /** The candidate's passport photo from their documents, once it has loaded. */
  photo?: Picture;
  live?: ConfirmedLive;
}

const MAP_HEIGHT = 176;

function Card({ title, icon, right, children }: { title?: string; icon?: IconName; right?: ReactNode; children: ReactNode }) {
  return (
    <View style={s.card}>
      {title ? (
        <View style={s.cardHead}>
          {icon ? <Icon name={icon} size={24} color={L.navy} /> : null}
          <Text style={[s.cardTitle, s.flex]} accessibilityRole="header">
            {title}
          </Text>
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}

function Good({ children }: { children: string }) {
  return (
    <View style={s.good}>
      <Icon name="tick" size={16} color={Maple.successText} />
      <Text style={s.goodText}>{children}</Text>
    </View>
  );
}

const Verified = () => (
  <View style={s.badge}>
    <Good>Verified</Good>
  </View>
);

function Line({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <View style={s.line}>
      <Icon name={icon} size={20} color={L.navy} />
      <View style={s.flex}>{children}</View>
    </View>
  );
}

function Head({ page, live }: Props) {
  return (
    <View style={s.head}>
      <View style={s.headText}>
        <View style={s.crumbs}>
          <Tap label="Home" onPress={() => live?.onHome?.()} style={s.crumbTap} hoverStyle={s.hover}>
            <Icon name="home" size={18} color={L.body} />
            <Text style={s.crumb}>Learner Dashboard</Text>
          </Tap>
          <Icon name="chevronRight" size={14} color={L.muted} />
          <Text style={s.crumb}>Registration</Text>
        </View>
        <Text style={s.brand}>Maple Online School</Text>
        <Text style={s.td}>{['Learner Dashboard', page.candidate.type].filter(Boolean).join(' — ')}</Text>
      </View>
      <View style={s.sitting}>
        <Text style={s.examChip}>{page.exam}</Text>
        <Text style={[s.td, s.medium]}>{page.country}</Text>
        {page.country === 'Uganda' ? <UgandaFlag /> : null}
      </View>
    </View>
  );
}

function Banner({ page, phone }: Props & { phone?: boolean }) {
  const titleType = usePageTitle();
  return (
    <View style={[s.banner, phone && s.stackStart]}>
      <View style={s.bannerText}>
        <View style={s.bigTick}>
          <Icon name="tick" size={28} color={Maple.white} />
        </View>
        <View style={s.flex}>
          <Text style={[s.title, phone && s.titlePhone, titleType]} {...PAGE_TITLE}>
            Registration Confirmed
          </Text>
          <Text style={s.td}>Your {page.exam} registration has been successfully submitted, verified, and confirmed.</Text>
        </View>
      </View>
      <View style={[s.badge, s.badgeBig]}>
        <Icon name="tick" size={20} color={Maple.successText} />
        <Text style={s.badgeBigText}>Evidence Verified</Text>
      </View>
    </View>
  );
}

function Candidate({ page, photo }: Props) {
  return (
    <Card>
      <View style={s.candidate}>
        {photo ? (
          <Image source={photo} style={s.photo} contentFit="cover" accessibilityLabel={`Passport photo of ${page.candidate.name}`} />
        ) : (
          <View style={[s.photo, s.noPhoto]}>
            <Icon name="person" size={44} color={L.muted} />
          </View>
        )}
        <View style={[s.flex, s.gapSmall]}>
          <Text style={s.name}>{page.candidate.name}</Text>
          {page.candidate.type ? <Text style={s.type}>{page.candidate.type}</Text> : null}
          {page.candidate.facts.map((f) => (
            <Line key={f.label} icon={f.icon}>
              <Text style={s.td}>
                {f.label}: <Text style={s.bold}>{f.value}</Text>
              </Text>
            </Line>
          ))}
        </View>
      </View>
    </Card>
  );
}

function Invitation({ of, live }: { of: NonNullable<ConfirmedPage['invitation']>; live?: ConfirmedLive }) {
  return (
    <Card title="School Admission Invitation" icon="cap" right={<Text style={[s.badge, s.goodText]}>Optional</Text>}>
      <View style={s.gap}>
        <Text style={s.td}>{of.text}</Text>
        {of.photo ? <Image source={of.photo} style={s.campus} contentFit="cover" accessibilityLabel={of.school} /> : null}
        {of.points.length > 0 ? (
          <View style={s.points}>
            {of.points.map((p) => (
              <View key={p} style={s.point}>
                <View style={s.pointTick}>
                  <Icon name="tick" size={14} color={Maple.successText} />
                </View>
                <Text style={[s.small, s.shrink]}>{p}</Text>
              </View>
            ))}
          </View>
        ) : null}
        <View style={s.actions}>
          <View style={s.grow}>
            <Button label="Apply for Admission" icon="external" block onPress={() => live?.onApply?.()} />
          </View>
          <View style={s.grow}>
            <Button label="Learn More" icon="info" variant="secondary" block onPress={() => live?.onSchool?.()} accessibilityHint={`Opens ${of.school}'s profile`} />
          </View>
        </View>
      </View>
    </Card>
  );
}

function Details({ page }: Props) {
  return (
    <Card title="Registration Details" icon="doc">
      {page.details.map((d) => (
        <View key={d.label} style={s.detail}>
          <Text style={[s.td, s.flex]}>{d.label}</Text>
          {d.good ? <Good>{d.value}</Good> : <Text style={[s.td, s.bold]}>{d.value}</Text>}
        </View>
      ))}
    </Card>
  );
}

function Centre({ title, place, board }: { title: string; place: Place; board: string }) {
  return (
    <Card title={title} icon="pin" right={<Verified />}>
      <View style={s.gapSmall}>
        <Text style={s.strong}>{place.name}</Text>
        {place.number ? (
          <Text style={s.small}>
            {board} Centre Code: <Text style={s.bold}>{place.number}</Text>
          </Text>
        ) : null}
        {place.hall ? (
          <Line icon="building">
            <Text style={s.td}>{place.hall}</Text>
          </Line>
        ) : null}
        {place.address ? (
          <Line icon="pin">
            <Text style={s.td}>{place.address}</Text>
          </Line>
        ) : null}
      </View>
    </Card>
  );
}

function Directions({ page, live, phone }: Props & { phone?: boolean }) {
  return (
    <Card title="Map & Directions" icon="map">
      <View style={[s.directions, phone && s.stack]}>
        <View style={phone ? undefined : s.plan}>
          <VenueMap venues={page.map} title={page.sitting.name} height={MAP_HEIGHT} />
        </View>
        <View style={[s.gap, !phone && s.flex]}>
          <Line icon="pin">
            <Text style={[s.td, s.bold]}>{[page.sitting.name, page.sitting.number].filter(Boolean).join(' – ')}</Text>
            <Text style={s.small}>{page.sitting.address}</Text>
          </Line>
          {page.distance ? (
            <Line icon="target">
              <Text style={s.small}>{page.distance}</Text>
            </Line>
          ) : null}
          {!live || live.onDirections ? <Button label="Get Directions" icon="send" block onPress={() => live?.onDirections?.()} accessibilityHint="Opens directions in your browser or maps app" /> : null}
        </View>
      </View>
    </Card>
  );
}

function Timetable({ page, phone }: Props & { phone?: boolean }) {
  // A phone has no room for a fourth column, so each paper's length goes under its time.
  const date = phone ? s.datePhone : s.date;
  return (
    <Card title={`${page.exam} Exam Timetable`} icon="calendar">
      {page.papers.length > 0 ? (
        <View style={s.table}>
          <View style={[s.row, s.rowHead]}>
            <Text style={[s.th, date]}>Date</Text>
            <Text style={[s.th, s.flex]}>Subject</Text>
            <Text style={[s.th, s.time]}>Time</Text>
            {phone ? null : <Text style={[s.th, s.length]}>Duration</Text>}
          </View>
          {page.papers.map((p) => (
            <View key={`${p.date} ${p.time} ${p.name}`} style={[s.row, s.topLine]}>
              <Text style={[s.cell, date]}>{p.date}</Text>
              <Text style={[s.cell, s.flex]}>{p.name}</Text>
              <Text style={[s.cell, s.time]}>{phone ? `${p.time}\n${p.length}` : p.time}</Text>
              {phone ? null : <Text style={[s.cell, s.length]}>{p.length}</Text>}
            </View>
          ))}
        </View>
      ) : null}
      {page.papersNote ? <Text style={[s.small, page.papers.length > 0 && s.note]}>{page.papersNote}</Text> : null}
      <View style={s.important}>
        <View style={s.importantHead}>
          <Icon name="info" size={22} color={Maple.blueText} />
          <Text style={s.cardTitle} accessibilityRole="header">
            Important
          </Text>
        </View>
        {[
          'Report to the sitting centre at least 30 minutes before each paper.',
          'Carry a valid identification document with your candidate number.',
          `Follow all ${page.board} examination regulations.`,
        ].map((line) => (
          <View key={line} style={s.bullet}>
            <Text aria-hidden style={s.small}>•</Text>
            <Text style={[s.small, s.flex]}>{line}</Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

function Download({ live }: Pick<Props, 'live'>) {
  return (
    <Card>
      <Button label="Download Confirmation (PDF)" icon="download" size="large" block busy={live?.downloading} busyLabel="Preparing…" onPress={() => live?.onDownload?.()} />
      {live?.error ? <ErrorText message={live.error} /> : null}
    </Card>
  );
}

function ConfirmedBody({ page, photo, live, phone }: Props & { phone?: boolean }) {
  const about = <Candidate page={page} photo={photo} />;
  const invite = page.invitation ? <Invitation of={page.invitation} live={live} /> : null;
  const where = (
    <>
      <Details page={page} />
      <Centre title="Registration Centre" place={page.registration} board={page.board} />
      <Centre title="Exam Sitting Centre" place={page.sitting} board={page.board} />
      <Directions page={page} live={live} phone={phone} />
    </>
  );
  const papers = (
    <>
      <Download live={live} />
      <Timetable page={page} phone={phone} />
    </>
  );
  return (
    <VisitFrame phone={phone}>
      <View style={s.page}>
        <Head page={page} live={live} />
        <Banner page={page} phone={phone} />
        {phone ? (
          // The optional invitation comes last on a phone, after everything the candidate needs for the exam.
          <>
            {about}
            {where}
            {papers}
            {invite}
          </>
        ) : (
          <View style={s.columns}>
            <View style={s.column}>
              {about}
              {invite}
            </View>
            <View style={s.column}>{where}</View>
            <View style={[s.column, s.papers]}>{papers}</View>
          </View>
        )}
      </View>
    </VisitFrame>
  );
}

export const ConfirmedDesk = (props: Props) => <ConfirmedBody {...props} />;
export const ConfirmedPhone = (props: Props) => <ConfirmedBody {...props} phone />;

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  gap: { gap: Space.md },
  gapSmall: { gap: Space.xs },
  hover: { backgroundColor: Maple.blueSoft },
  page: { gap: Space.md, marginBottom: Space.lg },
  stack: { flexDirection: 'column', alignItems: 'stretch' },
  stackStart: { flexDirection: 'column', alignItems: 'flex-start' },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md },
  column: { flex: 1, minWidth: 0, gap: Space.md },
  /** The timetable's four columns need a little more room than the other cards. */
  papers: { flex: 1.22 },
  plan: { flex: 1.2, minWidth: 0 },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Space.sm },
  headText: { flexShrink: 1, gap: Space.xxs },
  crumbs: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  crumbTap: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: 32, borderRadius: Radii.control },
  crumb: { ...TypeScale.label, color: L.body },
  brand: { ...TypeScale.pageTitle, color: L.navy },
  sitting: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  examChip: { ...TypeScale.body, fontWeight: '700', color: L.navy, borderWidth: 1, borderColor: Maple.borderStrong, borderRadius: Radii.control, paddingHorizontal: Space.md, paddingVertical: Space.xs, overflow: 'hidden' },
  medium: { fontWeight: '600' },
  banner: { flexDirection: 'row', alignItems: 'center', gap: Space.md, padding: Space.lg, borderRadius: Radii.panel, borderWidth: 1, borderColor: Maple.successText, backgroundColor: Maple.successSoft },
  bannerText: { flexDirection: 'row', alignItems: 'center', gap: Space.md, flexGrow: 1, flexShrink: 1 },
  bigTick: { width: 48, height: 48, borderRadius: Radii.pill, backgroundColor: Maple.successText, alignItems: 'center', justifyContent: 'center' },
  title: { ...TypeScale.pageTitle, color: Maple.successText },
  titlePhone: { ...TypeScale.sectionTitle },
  card: { backgroundColor: L.white, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.panel, padding: Space.md },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingBottom: Space.sm, marginBottom: Space.sm, borderBottomWidth: 1, borderBottomColor: Maple.border },
  cardTitle: { ...TypeScale.sectionTitle, color: L.navy },
  strong: { ...TypeScale.sectionTitle, color: L.navy },
  td: { ...TypeScale.body, color: L.navy },
  small: { ...TypeScale.bodySecondary, color: L.body },
  bold: { fontWeight: '700', color: L.navy },
  good: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  goodText: { ...TypeScale.label, fontWeight: '700', color: Maple.successText },
  badge: { backgroundColor: Maple.successSoft, borderRadius: Radii.control, paddingHorizontal: Space.sm, paddingVertical: Space.xxs, overflow: 'hidden' },
  badgeBig: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingHorizontal: Space.md, paddingVertical: Space.sm, borderWidth: 1, borderColor: Maple.successText },
  badgeBigText: { ...TypeScale.body, fontWeight: '700', color: Maple.successText },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm },
  candidate: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md },
  photo: { width: 104, height: 128, borderRadius: Radii.control },
  noPhoto: { alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.blueSoft },
  name: { ...TypeScale.pageTitle, color: L.navy },
  type: { ...TypeScale.label, fontWeight: '600', color: L.navy, alignSelf: 'flex-start', backgroundColor: Maple.blueSelected, borderRadius: Radii.control, paddingHorizontal: Space.sm, paddingVertical: Space.xxs, overflow: 'hidden' },
  campus: { width: '100%', aspectRatio: 2.4, borderRadius: Radii.control },
  points: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  point: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  pointTick: { width: 22, height: 22, borderRadius: Radii.pill, backgroundColor: Maple.successSoft, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  grow: { flexGrow: 1 },
  detail: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 34, paddingVertical: Space.xxs },
  directions: { flexDirection: 'row', gap: Space.md },
  table: { borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: 40, paddingHorizontal: Space.sm, paddingVertical: Space.xs },
  rowHead: { backgroundColor: Maple.blueSoft },
  topLine: { borderTopWidth: 1, borderTopColor: Maple.border },
  th: { ...TypeScale.label, fontWeight: '700', color: L.navy },
  cell: { ...TypeScale.bodySecondary, color: L.navy },
  date: { width: 126 },
  datePhone: { width: 70 },
  time: { width: 94 },
  length: { width: 60, textAlign: 'right' },
  note: { marginTop: Space.sm },
  important: { marginTop: Space.md, padding: Space.md, gap: Space.xs, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.blueSoft },
  importantHead: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  bullet: { flexDirection: 'row', gap: Space.sm },
});
