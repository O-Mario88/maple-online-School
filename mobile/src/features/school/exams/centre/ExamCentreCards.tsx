/** Exam centre setup's cards (Edwin's School Connect mockup 15): window, capacity, sitting centres, documents, charges and dates. */
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { IconButton, Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Choice } from '@/features/learner/exams/Choice';
import { Card, Pill } from '@/features/portal/PortalParts';
import type { IconName } from '@/lib/icons';

import type { CentreDocument, CentreVenue, CentreVisit, ExamCentrePage } from './examCentre';

export interface CardActions {
  choose: (exam: string, year?: number) => void;
  editOffer: () => void;
  addVenue: () => void;
  editVenue: (v: CentreVenue) => void;
  editVisit: (v: CentreVisit) => void;
  upload: (d: CentreDocument) => void;
  view: (d: CentreDocument) => void;
  download: (d: CentreDocument) => void;
}

interface CardProps {
  page: ExamCentrePage;
  on: CardActions;
  phone?: boolean;
}

function Head({ icon, title, line, right }: { icon: IconName; title: string; line?: string; right?: ReactNode }) {
  return (
    <View style={s.head}>
      <Icon name={icon} size={26} color={Maple.navy} />
      <View style={s.fill}>
        <Text style={s.title} accessibilityRole="header">
          {title}
        </Text>
        {line ? <Text style={s.line}>{line}</Text> : null}
      </View>
      {right}
    </View>
  );
}

function EditLink({ label, name, onPress }: { label: string; name: string; onPress: () => void }) {
  return (
    <Tap label={name} onPress={onPress} style={s.edit} hoverStyle={s.hover}>
      <Icon name="edit" size={16} color={Maple.blue} />
      <Text style={s.editText}>{label}</Text>
    </Tap>
  );
}

/** A labelled date box; pressing it opens the form that sets it, when the school does. */
function DateBox({ label, value, onPress, wide }: { label: string; value: string; onPress?: () => void; wide?: boolean }) {
  const box = (
    <>
      <Icon name="calendar" size={18} color={Maple.navy} />
      <Text style={s.boxText}>{value}</Text>
    </>
  );
  return (
    <View style={wide ? s.fieldWide : s.field}>
      <Text style={s.label}>{label}</Text>
      {onPress ? (
        <Tap label={`${label}: ${value}. Change it`} onPress={onPress} style={s.box} hoverStyle={s.hover}>
          {box}
        </Tap>
      ) : (
        <View style={s.box}>{box}</View>
      )}
    </View>
  );
}

export function WindowCard({ page, on, phone }: CardProps) {
  return (
    <Card style={s.card}>
      <Head icon="calendar" title="Exam window" />
      <View style={phone ? s.stack : s.row}>
        <View style={phone ? undefined : s.examBox}>
          <Choice label="Examination" value={page.exam} options={page.examOptions} onChange={(exam) => on.choose(exam)} small phone={phone} />
        </View>
        <Choice label="Window" value={page.year || undefined} options={page.yearOptions} onChange={(year) => on.choose(page.exam, year)} small phone={phone} />
      </View>
      <View style={phone ? s.stack : s.row}>
        <DateBox label="Registration deadline" value={page.deadline} onPress={page.open && page.verified ? on.editOffer : undefined} />
        <DateBox label={`Sitting period (${page.board})`} value={page.sitting} wide={!phone} />
      </View>
    </Card>
  );
}

const ROOM_ICONS: readonly IconName[] = ['building', 'people', 'layers'];

export function CapacityCard({ page, on, phone }: CardProps) {
  return (
    <Card style={s.card}>
      <Head
        icon="people"
        title="External capacity"
        line={page.verified ? 'Maximum number of candidates the centre can sit (all sittings).' : 'You set your capacity once Maple has verified your centre.'}
        right={page.open && page.verified ? <EditLink label="Edit" name="Edit the external capacity" onPress={on.editOffer} /> : null}
      />
      <View style={phone ? s.stack : s.row}>
        {page.rooms.map((r, i) => {
          const total = i === page.rooms.length - 1;
          const done = total && !!page.offer;
          return (
            <View key={r.label} style={[s.room, phone ? null : total ? s.roomWide : s.fill, done && s.roomOn]}>
              <Icon name={ROOM_ICONS[i]} size={26} color={done ? Maple.successText : Maple.navy} />
              <View style={s.fill}>
                <Text style={s.small}>{r.label}</Text>
                <Text style={[page.offer ? s.number : s.strong, done && s.good]}>{r.value}</Text>
              </View>
              {done ? <Icon name="verified" size={22} color={Maple.success} /> : null}
            </View>
          );
        })}
      </View>
    </Card>
  );
}

function VenueStatus({ v }: { v: CentreVenue }) {
  return (
    <View>
      <Pill label={v.status} tone={v.verified ? 'green' : 'orange'} icon={v.verified ? 'check' : 'clock'} />
    </View>
  );
}

export function VenuesCard({ page, on, phone }: CardProps) {
  return (
    <Card style={s.card}>
      <Head icon="shareNodes" title="Sitting centre mapping" line="Map distinct sitting centres (main and annex) for this examination window." />
      <View style={s.table}>
        {phone ? null : (
          <View style={[s.tr, s.th]}>
            <Text style={[s.thText, s.colName]}>Sitting centre</Text>
            <Text style={[s.thText, s.colCode]}>{page.board} code</Text>
            <Text style={[s.thText, s.colType]}>Type</Text>
            <Text style={[s.thText, s.colPlaces]}>Capacity</Text>
            <Text style={[s.thText, s.colStatus]}>Status</Text>
          </View>
        )}
        {page.venues.length === 0 ? <Text style={[s.line, s.none]}>No sitting centre yet. Add the hall where your candidates sit.</Text> : null}
        {page.venues.map((v, i) => (
          <Tap key={v.id} label={`${v.title}, ${v.code}, ${v.capacity} places, ${v.status}. Change it`} onPress={() => on.editVenue(v)} style={[s.tr, (i > 0 || !phone) && s.trLine]} hoverStyle={s.hover}>
            {phone ? (
              <>
                <View style={s.fill}>
                  <Text style={s.strong}>{v.title}</Text>
                  <Text style={s.small}>
                    {v.code} · {v.type} · {v.capacity} places
                  </Text>
                </View>
                <VenueStatus v={v} />
              </>
            ) : (
              <>
                <View style={[s.name, s.colName]}>
                  <Icon name="school" size={18} color={Maple.navy} />
                  <Text style={[s.cell, s.fill]}>{v.title}</Text>
                </View>
                <Text style={[s.cell, s.colCode]}>{v.code}</Text>
                <View style={s.colType}>
                  <Text style={s.type}>{v.type}</Text>
                </View>
                <Text style={[s.cell, s.colPlaces]}>{v.capacity}</Text>
                <View style={s.colStatus}>
                  <VenueStatus v={v} />
                </View>
              </>
            )}
          </Tap>
        ))}
      </View>
      {page.open ? (
        <Tap label="Add sitting centre" onPress={on.addVenue} style={s.add} hoverStyle={s.hover}>
          <Icon name="plus" size={18} color={Maple.navy} />
          <Text style={s.cell}>Add sitting centre</Text>
        </Tap>
      ) : null}
    </Card>
  );
}

const DOC_TONE = { good: 'green', waiting: 'orange', bad: 'red' } as const;
const DOC_ICON = { good: 'check', waiting: 'clock', bad: 'alert' } as const;

function DocumentLine({ d, on, phone }: { d: CentreDocument; on: CardActions; phone?: boolean }) {
  const pill = <Pill label={d.status.label} tone={DOC_TONE[d.status.tone]} icon={DOC_ICON[d.status.tone]} />;
  return (
    <View style={s.doc}>
      <View style={s.docIcon}>
        <Icon name="doc" size={20} color={Maple.navy} />
      </View>
      <View style={s.docText}>
        <Text style={s.strong}>{d.title}</Text>
        <Text style={s.small}>{d.meta}</Text>
        {d.note ? <Text style={s.bad}>{d.note}</Text> : null}
        {phone ? <View style={s.docPill}>{pill}</View> : null}
      </View>
      {phone ? null : <View>{pill}</View>}
      <View style={s.docActions}>
        {d.file ? <IconButton icon="eye" label={`View ${d.title}`} onPress={() => on.view(d)} /> : null}
        {d.file ? <IconButton icon="download" label={`Download ${d.title}`} onPress={() => on.download(d)} /> : null}
        <IconButton icon={d.file ? 'sync' : 'upload'} label={d.file ? `Replace ${d.title}` : `Upload ${d.label}`} onPress={() => on.upload(d)} />
      </View>
    </View>
  );
}

export function DocumentsCard({ page, on, phone }: CardProps) {
  return (
    <Card style={s.card}>
      <Head icon="doc" title="Required documents" line="Upload the documents Maple checks for centre verification." />
      <View>
        {page.documents.length === 0 ? <Text style={[s.line, s.none]}>No documents are asked for in this window yet.</Text> : null}
        {page.documents.map((d) => (
          <DocumentLine key={d.key} d={d} on={on} phone={phone} />
        ))}
      </View>
    </Card>
  );
}

function Charge({ label, amount, style, strong }: { label: string; amount: string; style?: object; strong?: boolean }) {
  return (
    <View style={[s.tr, style]}>
      <Text style={[s.cell, s.fill]}>{label}</Text>
      <Text style={strong ? s.strong : s.cell}>{amount}</Text>
    </View>
  );
}

export function ChargesCard({ page, on }: CardProps) {
  const { rows, total, own } = page.charges;
  return (
    <Card style={s.card}>
      <Head icon="receipt" title={`Charges (${page.board})`} line={`Applicable ${page.board} charges for this examination.`} />
      <View style={s.table}>
        <View style={[s.tr, s.th]}>
          <Text style={[s.thText, s.fill]}>Item</Text>
          <Text style={s.thText}>Amount (UGX)</Text>
        </View>
        {rows.length === 0 ? <Text style={[s.line, s.none]}>The board’s charges aren’t recorded yet.</Text> : null}
        {rows.map((r) => (
          <Charge key={r.label} {...r} style={s.trLine} />
        ))}
        {total ? <Charge {...total} style={s.total} strong /> : null}
      </View>
      {own ? (
        <View style={s.own}>
          <Text style={[s.small, s.fill]}>Your centre’s own charge: UGX {own} per candidate</Text>
          <EditLink label="Change" name="Change your centre’s charge" onPress={on.editOffer} />
        </View>
      ) : null}
    </Card>
  );
}

export function ScheduleCard({ page, on }: CardProps) {
  return (
    <Card style={s.card}>
      <Head icon="calendar" title="Appointment schedule" line="Proposed inspection and verification dates." />
      <View style={s.table}>
        {page.visits.map((v, i) => (
          <Tap key={v.key} label={`${v.label}: ${v.when || 'no date yet'}. Change it`} onPress={() => on.editVisit(v)} disabled={!page.open} style={[s.tr, i > 0 && s.trLine]} hoverStyle={s.hover}>
            <Text style={[s.cell, s.fill]}>{v.label}</Text>
            <View style={s.when}>
              <Icon name="calendar" size={16} color={v.when ? Maple.navy : Maple.blue} />
              <Text style={[v.when ? s.cell : s.editText, s.shrink]}>{v.when.replace(' · ', '\u00a0· ') || 'Propose a date'}</Text>
            </View>
          </Tap>
        ))}
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  card: { padding: Space.lg, gap: Space.md },
  row: { flexDirection: 'row', gap: Space.md },
  stack: { gap: Space.md },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm },
  title: { ...TypeScale.sectionTitle, color: Maple.navy },
  line: { ...TypeScale.bodySecondary, color: Maple.body },
  none: { padding: Space.md },
  edit: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: 44, paddingHorizontal: Space.sm, borderRadius: Radii.control },
  editText: { ...TypeScale.button, color: Maple.blue },
  hover: { backgroundColor: Maple.blueSoft },
  field: { flex: 1, minWidth: 0, gap: Space.xs },
  fieldWide: { flex: 1.5, minWidth: 0, gap: Space.xs },
  examBox: { flex: 2, minWidth: 0 },
  shrink: { flexShrink: 1 },
  label: { ...TypeScale.label, color: Maple.navy },
  box: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 48, paddingHorizontal: Space.md, borderWidth: 1, borderColor: Maple.borderStrong, borderRadius: Radii.control },
  boxText: { ...TypeScale.bodySecondary, color: Maple.navy, flexShrink: 1 },
  room: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, padding: Space.md, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.card, backgroundColor: Maple.canvas },
  roomWide: { flex: 1.3, minWidth: 0 },
  roomOn: { backgroundColor: Maple.successSoft, borderColor: Maple.successSoft },
  number: { ...TypeScale.sectionTitle, color: Maple.navy },
  good: { color: Maple.successText },
  bad: { ...TypeScale.meta, color: Maple.errorText },
  small: { ...TypeScale.meta, color: Maple.body },
  strong: { ...TypeScale.button, color: Maple.navy },
  cell: { ...TypeScale.bodySecondary, color: Maple.navy },
  table: { borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.card, overflow: 'hidden' },
  tr: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 44, paddingHorizontal: Space.md, paddingVertical: Space.sm },
  trLine: { borderTopWidth: 1, borderTopColor: Maple.border },
  th: { backgroundColor: Maple.canvas },
  thText: { ...TypeScale.label, color: Maple.navy },
  total: { backgroundColor: Maple.successSoft },
  colName: { flex: 2, minWidth: 0 },
  colCode: { flex: 0.9, minWidth: 0 },
  colType: { flex: 0.9, minWidth: 0, alignItems: 'flex-start' },
  colPlaces: { flex: 1.05, minWidth: 0 },
  colStatus: { flex: 1.35, minWidth: 0, alignItems: 'flex-start' },
  name: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  type: { ...TypeScale.meta, color: Maple.navy, backgroundColor: Maple.blueSoft, paddingHorizontal: Space.sm, paddingVertical: Space.xs, borderRadius: Radii.card, overflow: 'hidden' },
  add: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: Space.sm, minHeight: 44, paddingHorizontal: Space.md, borderWidth: 1, borderColor: Maple.borderStrong, borderRadius: Radii.control },
  doc: { flexDirection: 'row', alignItems: 'center', gap: Space.md, paddingVertical: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
  docIcon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control, backgroundColor: Maple.canvas },
  docText: { flex: 1, minWidth: 0 },
  docPill: { alignSelf: 'flex-start', marginTop: Space.xs },
  docActions: { flexDirection: 'row' },
  own: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  when: { flex: 1.2, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: Space.xs },
});
