/** Application review's candidate (Edwin's School Connect mockup 16): who they are, what they sent, and the decision. */
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Card, Pill } from '@/features/portal/PortalParts';

import type { CandidatePage, ReviewDocument } from './examReview';
import { PanelHead } from './ReviewQueueCard';

interface PanelProps {
  c: CandidatePage;
  phone?: boolean;
  onView: (d: ReviewDocument) => void;
  onCorrect: () => void;
  onInvite: () => void;
  /** On a phone, back to the queue. */
  onBack?: () => void;
}

function Facts({ facts, below, phone }: { facts: CandidatePage['facts']; below?: boolean; phone?: boolean }) {
  return (
    <View style={[s.facts, phone && s.factsPhone, below && s.factsBelow]}>
      {facts.map((f, i) => (
        <View key={f.label} style={phone ? [s.factRow, i > 0 && s.factsBelow] : [s.fact, i > 0 && s.factNext]}>
          <Text style={[s.small, phone && s.fill]}>{f.label}</Text>
          <Text style={[s.strong, phone && s.fill]}>{f.value}</Text>
        </View>
      ))}
    </View>
  );
}

const ICON = { green: 'check', orange: 'clock', red: 'alert', blue: 'clock', grey: undefined } as const;

function DocumentRow({ d, n, phone, onView }: { d: ReviewDocument; n: number; phone?: boolean; onView: (d: ReviewDocument) => void }) {
  const opens = d.kind !== 'file' || !!d.file;
  return (
    <View style={[s.tr, s.line]}>
      {phone ? null : <Text style={[s.strong, s.colNo]}>{n}</Text>}
      <View style={s.fill}>
        <Text style={s.cell}>{d.label}</Text>
        {d.note ? <Text style={s.note}>{d.note}</Text> : null}
        {phone ? (
          <View style={s.under}>
            <Pill label={d.status.label} tone={d.status.tone} icon={ICON[d.status.tone]} />
          </View>
        ) : null}
      </View>
      {phone ? null : (
        <View style={s.colStatus}>
          <Pill label={d.status.label} tone={d.status.tone} icon={ICON[d.status.tone]} />
        </View>
      )}
      <View style={s.colAction}>
        {opens ? (
          <Tap label={`View ${d.label}`} onPress={() => onView(d)} style={s.view} hoverStyle={s.hover}>
            <Icon name="eye" size={16} color={Maple.navy} />
            <Text style={s.cell}>View</Text>
          </Tap>
        ) : null}
      </View>
    </View>
  );
}

export function CandidatePanel({ c, phone, onView, onCorrect, onInvite, onBack }: PanelProps) {
  const consent = [`Guardian: ${c.consent.guardian}`, `Consent: ${c.consent.state}`, ...(c.consent.date ? [`Date: ${c.consent.date}`] : [])];
  return (
    <Card style={s.card}>
      {onBack ? (
        <Tap label="Back to the queue" onPress={onBack} style={s.back} hoverStyle={s.hover}>
          <Icon name="chevronLeft" size={18} color={Maple.blue} />
          <Text style={s.backText}>Back to the queue</Text>
        </Tap>
      ) : null}
      <PanelHead title={`Candidate review – ${c.reference}`} />
      <View style={s.who}>
        <View style={s.photo}>
          <Icon name="user" size={36} color={Maple.navy} />
        </View>
        <View style={s.fill}>
          <Text style={s.name}>{c.name}</Text>
          <Text style={s.type}>{c.type}</Text>
          {phone ? (
            <View style={s.under}>
              <Pill label={c.status.label} tone={c.status.tone} />
            </View>
          ) : null}
        </View>
        {phone ? null : (
          <View>
            <Pill label={c.status.label} tone={c.status.tone} />
          </View>
        )}
      </View>
      <View style={s.box}>
        <Facts facts={c.facts} phone={phone} />
        <Facts facts={c.venue} phone={phone} below />
      </View>
      <View>
        <View style={s.docsHead}>
          <Text style={s.docsTitle} accessibilityRole="header">
            Documents checklist
          </Text>
        </View>
        <View style={s.docs}>
          {phone ? null : (
            <View style={[s.tr, s.th]}>
              <Text style={[s.thText, s.colNo]}>#</Text>
              <Text style={[s.thText, s.fill]}>Document</Text>
              <Text style={[s.thText, s.colStatus]}>Status</Text>
              <Text style={[s.thText, s.colAction]}>Action</Text>
            </View>
          )}
          {c.documents.map((d, i) => (
            <DocumentRow key={d.key} d={d} n={i + 1} phone={phone} onView={onView} />
          ))}
        </View>
      </View>
      <View style={s.consent}>
        <Icon name="people" size={30} color={Maple.blue} />
        <View style={s.fill}>
          <Text style={s.strong}>Guardian consent</Text>
          <Text style={s.cell}>{consent.map((x) => x.replace(/ /g, '\u00a0')).join('  |  ')}</Text>
        </View>
      </View>
      {c.next ? <Text style={s.next}>{c.next}</Text> : null}
      <View style={[s.actions, phone && s.actionsPhone]}>
        <View style={phone ? undefined : s.fill}>
          <Button label="Request correction" icon="edit" variant="secondary" size="large" block disabled={!c.canCorrect} onPress={onCorrect} />
        </View>
        <View style={phone ? undefined : s.fill}>
          <Button label="Invite for verification" icon="userPlus" size="large" block disabled={!c.canInvite} onPress={onInvite} />
        </View>
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  card: { padding: Space.sm, gap: Space.md },
  back: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: Space.xs, minHeight: 44, paddingRight: Space.sm },
  backText: { ...TypeScale.button, color: Maple.blue },
  hover: { backgroundColor: Maple.blueSoft },
  who: { flexDirection: 'row', alignItems: 'center', gap: Space.md, paddingHorizontal: Space.sm },
  photo: { width: 72, height: 60, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control, backgroundColor: Maple.blueSelected },
  name: { ...TypeScale.sectionTitle, color: Maple.navy },
  type: { ...TypeScale.bodySecondary, color: Maple.body },
  under: { alignSelf: 'flex-start', marginTop: Space.xs },
  box: { borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control },
  facts: { flexDirection: 'row' },
  factsPhone: { flexDirection: 'column' },
  factRow: { flexDirection: 'row', alignItems: 'center', gap: Space.md, paddingHorizontal: Space.md, paddingVertical: Space.sm },
  factsBelow: { borderTopWidth: 1, borderTopColor: Maple.border },
  fact: { flex: 1, minWidth: 0, paddingHorizontal: Space.md, paddingVertical: Space.sm },
  factNext: { borderLeftWidth: 1, borderLeftColor: Maple.border },
  small: { ...TypeScale.meta, color: Maple.body },
  strong: { ...TypeScale.button, color: Maple.navy },
  cell: { ...TypeScale.bodySecondary, color: Maple.navy },
  note: { ...TypeScale.meta, color: Maple.errorText },
  docsHead: { minHeight: 40, justifyContent: 'center', paddingHorizontal: Space.md, backgroundColor: Maple.navy, borderTopLeftRadius: Radii.control, borderTopRightRadius: Radii.control },
  docsTitle: { ...TypeScale.button, color: Maple.white },
  docs: { borderWidth: 1, borderTopWidth: 0, borderColor: Maple.border, borderBottomLeftRadius: Radii.control, borderBottomRightRadius: Radii.control },
  tr: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 44, paddingHorizontal: Space.md, paddingVertical: Space.xs },
  th: { minHeight: 36, backgroundColor: Maple.blueSoft },
  thText: { ...TypeScale.label, color: Maple.navy },
  line: { borderTopWidth: 1, borderTopColor: Maple.border },
  colNo: { width: 28 },
  colStatus: { width: 132, alignItems: 'flex-start' },
  colAction: { width: 92 },
  view: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.xs, minHeight: 36, borderWidth: 1, borderColor: Maple.borderStrong, borderRadius: Radii.control },
  consent: { flexDirection: 'row', alignItems: 'center', gap: Space.md, padding: Space.md, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control, backgroundColor: Maple.blueSoft },
  next: { ...TypeScale.bodySecondary, color: Maple.body, paddingHorizontal: Space.sm },
  actions: { flexDirection: 'row', gap: Space.md, paddingHorizontal: Space.sm, paddingBottom: Space.sm },
  actionsPhone: { flexDirection: 'column' },
});
