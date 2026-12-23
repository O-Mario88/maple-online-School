/**
 * Exam Verification Appointment Confirmed (Edwin's School Connect mockup 13, approved 19 Dec 2026): the booked visit,
 * the pass to show there, where it is and what to bring, and two plain reminders: the board has not registered the
 * candidate yet, and the examination is sat elsewhere. The design build draws the sample; the real page passes its
 * actions (LivePass).
 */
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { MapleLogo } from '@/components/brand/MapleLogo';
import { Icon } from '@/components/icon';
import { Button, ErrorText, Tap, usePageTitle } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { L } from '@/features/learner/frame/LightFrame';
import { PAGE_TITLE } from '@/lib/fonts/type';
import type { IconName } from '@/lib/icons';

import { VenueMap } from '../apply/VenueMap';
import { code39, type PassData } from './visit';
import { VisitFrame } from './VisitFrame';

/** What the real page does when a control is pressed; the design build leaves them out. */
export interface PassLive {
  onPrint?: () => void;
  onDownload?: () => void;
  onReschedule?: () => void;
  /** Left out when Maple doesn't know where the centre is. */
  onMap?: () => void;
  downloading?: boolean;
  error?: string;
}

interface Props {
  page: PassData;
  live?: PassLive;
}

const MAP_HEIGHT = 170;
const BAR_HEIGHT = 30;
/** The pass's shorter names for two of the details. */
const PASS_LABEL: Record<string, string> = { 'Candidate Name': 'Candidate', 'Application Reference': 'Application Ref' };

function Card({ title, right, children, style }: { title: string; right?: ReactNode; children: ReactNode; style?: object }) {
  return (
    <View style={[s.card, style]}>
      <View style={s.cardHead}>
        <Text style={[s.cardTitle, s.shrink]} accessibilityRole="header">
          {title}
        </Text>
        {right}
      </View>
      {children}
    </View>
  );
}

function Barcode({ text }: { text: string }) {
  return (
    <View style={s.barcode} accessible accessibilityRole="image" accessibilityLabel={`Barcode of ${text}`}>
      {code39(text).map((width, i) => (
        <View key={i} style={[{ width }, i % 2 === 0 && s.bar]} />
      ))}
    </View>
  );
}

function PassLine({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <View style={s.passLine}>
      <Icon name={icon} size={22} color={L.ink} />
      <View style={s.shrink}>{children}</View>
    </View>
  );
}

function Pass({ page, phone }: { page: PassData; phone?: boolean }) {
  return (
    <View style={s.pass}>
      <View style={[s.passHead, phone && s.stackStart]}>
        <View style={s.brand}>
          <MapleLogo size={36} noSlogan />
          <Text style={s.caps}>NATIONAL EXAM REGISTRATION</Text>
        </View>
        <View style={phone ? undefined : s.passMark}>
          <View style={s.passBadge}>
            <Text style={s.passBadgeText}>APPOINTMENT PASS</Text>
          </View>
          <Text style={s.caps}>EXAM VERIFICATION</Text>
        </View>
      </View>
      <View style={[s.passBody, phone && s.stack]}>
        <View style={phone ? undefined : s.passFacts}>
          {page.facts.slice(0, -1).map((f) => (
            <View key={f.label} style={s.passFact}>
              <Text style={[s.small, s.passLabel]}>{PASS_LABEL[f.label] ?? f.label}:</Text>
              <Text style={[s.small, s.bold, s.passValue]}>{f.value}</Text>
            </View>
          ))}
        </View>
        <View style={phone ? undefined : s.passSide}>
          <View style={s.when}>
            <PassLine icon="calendar">
              <Text style={s.whenText}>{page.day}</Text>
            </PassLine>
            <PassLine icon="clock">
              <Text style={s.whenText}>{page.time}</Text>
            </PassLine>
            <PassLine icon="pin">
              <Text style={s.whenText}>{page.place.name}</Text>
              <Text style={s.small}>{page.place.line}</Text>
            </PassLine>
          </View>
          <Barcode text={page.reference} />
        </View>
      </View>
    </View>
  );
}

function Tick({ children }: { children: ReactNode }) {
  return (
    <View style={s.tickRow}>
      <View style={s.tick}>
        <Icon name="tick" size={16} color={Maple.white} />
      </View>
      <View style={s.flex}>{children}</View>
    </View>
  );
}

function Banner({ phone }: { phone?: boolean }) {
  const titleType = usePageTitle();
  return (
    <View style={s.banner}>
      <View style={[s.tick, s.tickBig]}>
        <Icon name="tick" size={28} color={Maple.white} />
      </View>
      <View style={s.flex}>
        <Text style={[s.title, phone && s.titlePhone, titleType]} {...PAGE_TITLE}>
          Exam Verification Appointment Confirmed
        </Text>
        <Text style={s.lead}>Your appointment for national exam verification has been confirmed. Download and print your appointment pass.</Text>
      </View>
    </View>
  );
}

function Venue({ page, live, style }: Props & { style?: object }) {
  return (
    <Card title="Venue & Location" style={style}>
      <PassLine icon="pin">
        <Text style={s.strong}>{page.place.name}</Text>
        <Text style={s.small}>{page.place.line}</Text>
      </PassLine>
      <View style={s.map}>
        <VenueMap venues={page.map} title={page.place.name} height={MAP_HEIGHT} />
      </View>
      {!live || live.onMap ? (
        <View style={s.start}>
          <Button label="View on Map" icon="external" variant="secondary" onPress={() => live?.onMap?.()} accessibilityHint="Opens a map in your browser or maps app" />
        </View>
      ) : null}
    </Card>
  );
}

function PassPage({ page, live, phone }: Props & { phone?: boolean }) {
  const row = [s.row, phone && s.stack];
  return (
    <VisitFrame phone={phone}>
      <View style={s.page}>
        <Banner phone={phone} />
        <View style={row}>
          <Card title="Candidate & Exam Details" style={phone ? undefined : s.left}>
            {page.facts.map((f, i) => (
              <View key={f.label} style={[s.fact, i > 0 && s.topLine]}>
                <Text style={[s.td, s.factLabel]}>{f.label}</Text>
                <Text style={[s.td, s.bold, s.factValue]}>{f.value}</Text>
              </View>
            ))}
          </Card>
          <Card
            title="Appointment Pass (Printable)"
            style={phone ? undefined : s.right}
            right={
              <Tap label="Print or save the pass as a PDF" onPress={() => live?.onPrint?.()} style={s.print} hoverStyle={s.hover}>
                <Icon name="print" size={22} color={L.ink} />
                <Text style={s.printText}>Print / Save as PDF</Text>
              </Tap>
            }>
            <Pass page={page} phone={phone} />
          </Card>
        </View>
        <View style={row}>
          <Venue page={page} live={live} style={phone ? undefined : s.left} />
          <View style={[s.gap, !phone && s.right]}>
            <Card title="What to Bring">
              <View style={s.gap}>
                <Tick>
                  <Text style={s.td}>Your original, valid identification document</Text>
                  <Text style={s.small}>(e.g., National ID, Passport, or other government-issued ID)</Text>
                </Tick>
                <Tick>
                  <View style={s.reference}>
                    <Text style={s.td}>Your application reference:</Text>
                    <Text style={[s.td, s.bold, s.chip]}>{page.reference}</Text>
                  </View>
                </Tick>
              </View>
            </Card>
            {live?.error ? <ErrorText message={live.error} /> : null}
            <View style={[s.actions, phone && s.stack]}>
              <View style={phone ? undefined : s.wide}>
                <Button label="Download Appointment Pass" icon="download" size="large" block busy={live?.downloading} busyLabel="Preparing…" onPress={() => live?.onDownload?.()} />
              </View>
              <View style={phone ? undefined : s.narrow}>
                <Button label="Reschedule" icon="calendar" variant="secondary" size="large" block onPress={() => live?.onReschedule?.()} />
              </View>
            </View>
          </View>
        </View>
        <View style={row}>
          <View style={[s.card, s.tint, s.foot, !phone && s.left]}>
            <Icon name="school" size={36} color={L.ink} />
            <View style={[s.flex, s.footText]}>
              <Text style={s.cardTitle} accessibilityRole="header">
                {page.board.title}
              </Text>
              <Text style={s.pending}>{page.board.status}</Text>
              <Text style={s.small}>{page.board.note}</Text>
            </View>
          </View>
          {page.sitting ? (
            <View style={[s.card, s.tint, s.foot, phone ? s.stack : s.right]}>
              <View style={phone ? undefined : s.flex}>
                <View style={s.sittingHead}>
                  <Icon name="pin" size={26} color={L.ink} />
                  <Text style={[s.cardTitle, s.shrink]} accessibilityRole="header">
                    Exam Sitting Venue (for the Actual Exams)
                  </Text>
                </View>
                <Text style={s.strong}>{page.sitting}</Text>
                <Text style={s.small}>This is where the actual exams are sat, not where your appointment is.</Text>
              </View>
              <View style={s.none}>
                <Icon name="ban" size={22} color={Maple.errorText} />
                <Text style={s.noneText}>No admissions, no enrolment.</Text>
              </View>
            </View>
          ) : null}
        </View>
      </View>
    </VisitFrame>
  );
}

export const PassDesk = (props: Props) => <PassPage {...props} />;
export const PassPhone = (props: Props) => <PassPage {...props} phone />;

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  start: { alignItems: 'flex-start' },
  bold: { fontWeight: '700' },
  hover: { backgroundColor: Maple.blueSoft },
  gap: { gap: Space.md },
  page: { gap: Space.md, marginBottom: Space.lg },
  row: { flexDirection: 'row', alignItems: 'stretch', gap: Space.md },
  stack: { flexDirection: 'column', alignItems: 'stretch' },
  stackStart: { flexDirection: 'column', alignItems: 'flex-start' },
  left: { width: '45%' },
  right: { flex: 1, minWidth: 0 },
  wide: { flex: 2, minWidth: 0 },
  narrow: { flex: 1, minWidth: 0 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: Space.lg, padding: Space.lg, borderRadius: Radii.panel, backgroundColor: Maple.successSoft },
  title: { ...TypeScale.displayTitle, color: L.navy },
  titlePhone: { ...TypeScale.pageTitle },
  lead: { ...TypeScale.lead, color: L.body },
  card: { backgroundColor: L.white, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.panel, padding: Space.md },
  cardHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Space.sm, marginBottom: Space.sm },
  cardTitle: { ...TypeScale.sectionTitle, color: L.navy },
  strong: { ...TypeScale.sectionTitle, color: L.navy },
  td: { ...TypeScale.body, color: L.navy },
  small: { ...TypeScale.bodySecondary, color: L.body },
  topLine: { borderTopWidth: 1, borderTopColor: Maple.border },
  fact: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 40, paddingVertical: Space.xs },
  factLabel: { flex: 2 },
  factValue: { flex: 3 },
  print: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: 36, paddingHorizontal: Space.xs, borderRadius: Radii.control },
  printText: { ...TypeScale.label, color: L.navy },
  pass: { borderWidth: 1, borderColor: L.ink, borderRadius: Radii.panel, padding: Space.md, gap: Space.md },
  passHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.md, paddingBottom: Space.sm, borderBottomWidth: 1, borderStyle: 'dashed', borderColor: Maple.borderStrong },
  brand: { gap: Space.xxs },
  caps: { ...TypeScale.meta, color: L.ink },
  passMark: { alignItems: 'center' },
  passBadge: { backgroundColor: L.navy, borderRadius: Radii.control, paddingHorizontal: Space.md, paddingVertical: Space.xxs, marginBottom: Space.xxs },
  passBadgeText: { ...TypeScale.body, fontWeight: '700', color: Maple.white },
  passBody: { flexDirection: 'row', gap: Space.md },
  passFacts: { flex: 11, minWidth: 0 },
  passFact: { flexDirection: 'row', gap: Space.xs, paddingVertical: 2 },
  passLabel: { flex: 2 },
  passValue: { flex: 3, color: L.navy },
  passSide: { flex: 10, minWidth: 0 },
  when: { backgroundColor: Maple.blueSoft, borderRadius: Radii.control, padding: Space.sm, gap: Space.xs },
  whenText: { ...TypeScale.body, fontWeight: '700', color: L.navy },
  passLine: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm },
  barcode: { flexDirection: 'row', height: BAR_HEIGHT, alignSelf: 'flex-end', marginTop: Space.sm },
  bar: { backgroundColor: L.navy },
  map: { marginVertical: Space.sm },
  tickRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md },
  tick: { width: 26, height: 26, borderRadius: Radii.pill, backgroundColor: Maple.successText, alignItems: 'center', justifyContent: 'center' },
  tickBig: { width: 48, height: 48 },
  reference: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.xs },
  chip: { backgroundColor: Maple.blueSelected, borderRadius: Radii.control, paddingHorizontal: Space.sm, paddingVertical: Space.xxs, overflow: 'hidden' },
  actions: { flexDirection: 'row', gap: Space.md },
  tint: { backgroundColor: Maple.blueSoft, borderColor: Maple.borderStrong },
  foot: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  footText: { gap: Space.xs, alignItems: 'flex-start' },
  pending: { ...TypeScale.label, fontWeight: '700', color: Maple.warningText, backgroundColor: Maple.warningSoft, borderRadius: Radii.control, paddingHorizontal: Space.md, paddingVertical: Space.xs, overflow: 'hidden' },
  sittingHead: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, marginBottom: Space.xs },
  none: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: Space.xs, backgroundColor: Maple.errorSoft, borderRadius: Radii.control, paddingHorizontal: Space.md, paddingVertical: Space.sm },
  noneText: { ...TypeScale.label, fontWeight: '700', color: Maple.errorText },
});
