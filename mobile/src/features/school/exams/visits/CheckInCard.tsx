/** Physical verification's check-in (Edwin's School Connect mockup 17): the originals, the person and the signature. */
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, IconButton, Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Card, Pill } from '@/features/portal/PortalParts';

import type { CheckInPage, OriginalRow, VisitFile } from './examVisits';
import { SignatureDrawing } from './Signature';

export interface CheckInActions {
  checkIn: (here: boolean) => Promise<void> | void;
  missed: () => void;
  original: (key: string, seen: boolean) => Promise<void> | void;
  identity: (matched: boolean) => Promise<void> | void;
  sign: () => void;
  open: (f: VisitFile) => void;
  slip: () => Promise<void> | void;
  verify: () => Promise<void> | void;
}

interface CardProps {
  c: CheckInPage;
  on: CheckInActions;
  phone?: boolean;
}

/** A green line saying a check is made, with its undoing while the visit is open. */
function Done({ text, undo, onUndo }: { text: string; undo?: string; onUndo?: () => void }) {
  return (
    <View style={s.done}>
      <Icon name="check" size={20} color={Maple.successText} />
      <Text style={[s.doneText, s.fill]}>{text}</Text>
      {undo && onUndo ? (
        <Tap label={undo} onPress={onUndo} style={s.undo} hoverStyle={s.undoHover}>
          <Text style={s.undoText}>Undo</Text>
        </Tap>
      ) : null}
    </View>
  );
}

function Part({ title, line, children }: { title: string; line: string; children: ReactNode }) {
  return (
    <View style={s.part}>
      <Text style={s.partTitle} accessibilityRole="header">
        {title}
      </Text>
      <Text style={s.line}>{line}</Text>
      <View style={s.partBody}>{children}</View>
    </View>
  );
}

function Original({ o, c, on, first }: { o: OriginalRow; c: CheckInPage; on: CheckInActions; first: boolean }) {
  const { copy } = o;
  const seen = <Pill label="Verified" tone="green" icon="tick" />;
  return (
    <View style={[s.original, !first && s.rule]}>
      <Icon name={o.key === 'identity' ? 'idCard' : 'doc'} size={20} color={Maple.navy} />
      <Text style={[s.cell, s.fill]}>{o.label}</Text>
      {copy ? <IconButton icon="eye" label={`View the copy sent of ${o.label}`} onPress={() => on.open(copy)} /> : null}
      {o.seen ? (
        c.canCheck ? (
          <Tap label={`Verified: ${o.label}. Undo it`} role="checkbox" checked onPress={() => void on.original(o.key, false)} style={s.mark}>
            {seen}
          </Tap>
        ) : (
          <View>{seen}</View>
        )
      ) : (
        <Tap label={`Mark the original of ${o.label} as seen`} role="checkbox" checked={false} disabled={!c.canCheck} onPress={() => void on.original(o.key, true)} style={[s.mark, s.markBox, !c.canCheck && s.off]} hoverStyle={s.hover}>
          <Text style={s.markText}>Mark seen</Text>
        </Tap>
      )}
    </View>
  );
}

function Signature({ c, on, phone }: CardProps) {
  const { signature } = c;
  const facts = [
    { label: c.self ? 'Candidate name' : 'Guardian name', value: signature?.name ?? c.signer.name },
    { label: 'Relationship', value: signature?.relationship ?? c.signer.relationship },
    { label: 'Signed at', value: signature?.at ?? 'Not signed yet' },
  ];
  return (
    <View style={[s.sign, phone && s.signPhone]}>
      <View style={phone ? undefined : s.fill}>
        {signature ? (
          <SignatureDrawing strokes={signature.strokes} name={signature.name} />
        ) : (
          <Tap label="Take the signature" disabled={!c.canCheck} onPress={on.sign} style={[s.empty, !c.canCheck && s.off]} hoverStyle={s.hover}>
            <Icon name="edit" size={20} color={Maple.blue} />
            <Text style={s.markText}>Sign here</Text>
          </Tap>
        )}
      </View>
      <View style={phone ? undefined : s.fill}>
        {facts.map((f) => (
          <View key={f.label} style={s.signFact}>
            <Text style={[s.small, s.signLabel]}>{f.label}</Text>
            <Text style={[s.cell, s.fill]}>{f.value}</Text>
          </View>
        ))}
        {signature && c.canCheck ? (
          <Tap label="Take the signature again" onPress={on.sign} style={s.again} hoverStyle={s.hover}>
            <Text style={s.undoText}>Sign again</Text>
          </Tap>
        ) : null}
      </View>
    </View>
  );
}

function Arrival({ c, on, phone }: CardProps) {
  if (c.checkedIn) return <Done text={c.checkedIn} undo={c.canCheck ? 'Undo the check-in' : undefined} onUndo={() => void on.checkIn(false)} />;
  if (!c.atVisit) return null;
  return (
    <View style={[s.arrive, phone && s.arrivePhone]}>
      <View style={phone ? undefined : s.fill}>
        <Button label="Check in" icon="tick" block onPress={() => on.checkIn(true)} />
      </View>
      {c.missed ? null : (
        <View style={phone ? undefined : s.fill}>
          <Button label="Did not come" variant="secondary" block onPress={on.missed} />
        </View>
      )}
    </View>
  );
}

export function CheckInCard({ c, on, phone }: CardProps) {
  const { photo } = c;
  return (
    <Card style={s.card}>
      <View style={s.part}>
        <View style={s.nameRow}>
          <Text style={s.title} accessibilityRole="header">
            Check in: {c.name}
          </Text>
          <Text style={s.chip}>{c.reference}</Text>
        </View>
        <View style={[s.facts, phone && s.factsPhone]}>
          {c.facts.map((f, i) => (
            <View key={f.label} style={[s.fact, !phone && (i === 0 ? s.fill : s.factNext)]}>
              <Icon name={f.icon} size={20} color={Maple.navy} />
              <View style={s.shrink}>
                <Text style={s.small}>{f.label}</Text>
                <Text style={s.strong}>{f.value}</Text>
              </View>
            </View>
          ))}
        </View>
        <Arrival c={c} on={on} phone={phone} />
      </View>
      <Part title="Originals checklist" line="Sight and verify the required original documents.">
        <View style={s.box}>
          {c.originals.map((o, i) => (
            <Original key={o.key} o={o} c={c} on={on} first={i === 0} />
          ))}
        </View>
      </Part>
      <Part title="Identity match" line="Confirm that the person present matches the applicant record.">
        {c.identity ? (
          <Done text={c.identity} undo={c.canCheck ? 'Undo the identity match' : undefined} onUndo={() => void on.identity(false)} />
        ) : (
          <View style={[s.arrive, phone && s.arrivePhone]}>
            {photo ? (
              <View style={phone ? undefined : s.fill}>
                <Button label="View their photo" icon="eye" variant="secondary" block onPress={() => on.open(photo)} />
              </View>
            ) : null}
            <View style={phone ? undefined : s.fill}>
              <Button label="Confirm identity" icon="tick" block disabled={!c.canCheck} onPress={() => on.identity(true)} />
            </View>
          </View>
        )}
      </Part>
      <Part title={c.self ? 'Candidate signature' : 'Guardian signature'} line={`Capture the ${c.self ? 'candidate’s' : 'guardian’s'} signature to confirm physical verification.`}>
        <Signature c={c} on={on} phone={phone} />
      </Part>
      <View style={[s.part, s.last]}>
        {c.next ? <Text style={s.line}>{c.next}</Text> : null}
        <View style={[s.actions, phone && s.actionsPhone]}>
          <Button label="Print verification slip" icon="print" variant="secondary" size="large" block={phone} disabled={!c.slip} busyLabel="Preparing" onPress={on.slip} />
          <Button label={c.atVisit ? 'Mark verified' : 'Verified'} icon="tick" size="large" block={phone} disabled={!c.canVerify} busyLabel="Saving" onPress={on.verify} />
        </View>
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  card: { paddingVertical: Space.xs },
  part: { gap: Space.xs, paddingVertical: Space.md, borderBottomWidth: 1, borderBottomColor: Maple.border },
  last: { borderBottomWidth: 0 },
  partTitle: { ...TypeScale.cardTitle, color: Maple.navy },
  partBody: { paddingTop: Space.xs },
  line: { ...TypeScale.bodySecondary, color: Maple.body },
  nameRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.sm },
  title: { ...TypeScale.sectionTitle, color: Maple.navy, flexShrink: 1 },
  chip: { ...TypeScale.label, color: Maple.body, backgroundColor: Maple.blueSelected, paddingHorizontal: Space.sm, paddingVertical: Space.xs, borderRadius: Radii.control, overflow: 'hidden' },
  facts: { flexDirection: 'row', paddingVertical: Space.sm },
  factsPhone: { flexDirection: 'column', gap: Space.sm },
  fact: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  factNext: { flexShrink: 0, marginLeft: Space.sm, borderLeftWidth: 1, borderLeftColor: Maple.border, paddingLeft: Space.sm },
  small: { ...TypeScale.meta, color: Maple.body },
  strong: { ...TypeScale.button, color: Maple.navy },
  cell: { ...TypeScale.bodySecondary, color: Maple.navy },
  done: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 44, paddingLeft: Space.md, paddingRight: Space.xs, borderRadius: Radii.control, backgroundColor: Maple.successSoft },
  doneText: { ...TypeScale.button, color: Maple.successText },
  undo: { minHeight: 36, justifyContent: 'center', paddingHorizontal: Space.sm, borderRadius: Radii.control },
  undoHover: { backgroundColor: Maple.surface },
  undoText: { ...TypeScale.label, color: Maple.blueText },
  arrive: { flexDirection: 'row', gap: Space.sm },
  arrivePhone: { flexDirection: 'column' },
  box: { borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control },
  original: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 48, paddingVertical: Space.xs, paddingHorizontal: Space.md },
  rule: { borderTopWidth: 1, borderTopColor: Maple.border },
  mark: { minHeight: 36, justifyContent: 'center' },
  markBox: { paddingHorizontal: Space.md, borderWidth: 1, borderColor: Maple.borderStrong, borderRadius: Radii.control },
  markText: { ...TypeScale.label, color: Maple.blueText },
  off: { opacity: 0.45 },
  hover: { backgroundColor: Maple.blueSoft },
  sign: { flexDirection: 'row', alignItems: 'center', gap: Space.lg },
  signPhone: { flexDirection: 'column', alignItems: 'stretch', gap: Space.md },
  empty: { aspectRatio: 2.5, width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.sm, borderWidth: 1, borderStyle: 'dashed', borderColor: Maple.borderStrong, borderRadius: Radii.control },
  signFact: { flexDirection: 'row', gap: Space.sm, paddingVertical: Space.xs },
  signLabel: { width: 96 },
  again: { alignSelf: 'flex-start', minHeight: 36, justifyContent: 'center', paddingRight: Space.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: Space.md, paddingTop: Space.xs },
  actionsPhone: { flexDirection: 'column', flexWrap: 'nowrap' },
});
