/**
 * Step 5, Review & Submit (Dec 2026 reference 32): what the teacher gave, step by step, with a way back
 * to each; the two confirmations; and beside them whether the application is ready (the API's list of
 * what is still needed) and what happens next. A submitted application shows the same summary, read-only.
 */
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { ControlHeight, IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import type { IconName } from '@/lib/icons';

import { type Answers, type ApplicationDocument, countryName, DEGREES, type DocumentKind, LEVELS, labelsOf, MODES, type StepKey } from './application';
import { CheckLine, Cols, IconTile } from './FormParts';
import type { StepProps } from './step-props';

export interface Confirmations {
  accurate: boolean;
  terms: boolean;
}

interface ReviewProps extends Pick<StepProps, 'answers' | 'application'> {
  editable: boolean;
  go: (step: StepKey) => void;
  confirm: Confirmations;
  setConfirm: (next: Confirmations) => void;
}

const NONE = 'Not given';
const or = (s: string) => (s.trim() ? s : NONE);

function Item({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.item}>
      <Text style={s.itemLabel}>{label}</Text>
      <Text style={s.itemValue} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

function Summary({ icon, title, step, editable, go, children }: { icon: IconName; title: string; step: StepKey; editable: boolean; go: (s: StepKey) => void; children: ReactNode }) {
  return (
    <View style={s.summary}>
      <IconTile icon={icon} />
      <View style={s.grow}>
        <View style={s.summaryHead}>
          <Text style={s.summaryTitle} accessibilityRole="header">
            {title}
          </Text>
          {editable ? (
            <Tap label={`Edit ${title}`} onPress={() => go(step)} style={s.edit} hoverStyle={s.editHover}>
              <Icon name="edit" size={IconSize.inline} color={Maple.navy} />
              <Text style={s.editText}>Edit</Text>
            </Tap>
          ) : null}
        </View>
        <View style={s.items}>{children}</View>
      </View>
    </View>
  );
}

/** The highest qualification given, by level. */
function highest(a: Answers) {
  const rank = (level: string) => DEGREES.findIndex((d) => d.key === level);
  return [...a.education].sort((x, y) => rank(y.level) - rank(x.level))[0];
}

function uploaded(docs: readonly ApplicationDocument[], kind: DocumentKind, optional = false) {
  const n = docs.filter((d) => d.kind === kind).length;
  if (n > 0) return `Uploaded (${n})`;
  return optional ? 'Not uploaded (optional)' : 'Not uploaded';
}

const NEXT: readonly { icon: IconName; title: string; body: string }[] = [
  { icon: 'clipboard', title: 'Application Review', body: "Maple's team reviews your application." },
  { icon: 'shield', title: 'Verification', body: 'We check your documents, credentials and teaching eligibility.' },
  { icon: 'bell', title: "You'll Get an Update", body: "We'll tell you in your Maple inbox once a decision is made." },
];

function Side({ missing, editable }: { missing: readonly string[]; editable: boolean }) {
  return (
    <View style={s.side}>
      {editable ? (
        missing.length === 0 ? (
          <View style={[s.ready, s.readyOk]}>
            <Icon name="sealCheck" size={IconSize.feature} color={Maple.success} />
            <Text style={s.readyTitle}>Application Ready</Text>
            <Text style={s.readyBody}>Your teaching application is complete and ready to submit.</Text>
          </View>
        ) : (
          <View style={s.ready}>
            <Text style={s.readyTitle}>Still needed</Text>
            {missing.map((m) => (
              <View key={m} style={s.need}>
                <Icon name="alert" size={IconSize.inline} color={Maple.warningText} />
                <Text style={s.needText}>{m}</Text>
              </View>
            ))}
          </View>
        )
      ) : null}
      <Text style={s.nextTitle} accessibilityRole="header">
        What happens next?
      </Text>
      {NEXT.map((n) => (
        <View key={n.title} style={s.nextRow}>
          <IconTile icon={n.icon} size={ControlHeight.standard} />
          <View style={s.grow}>
            <Text style={s.nextName}>{n.title}</Text>
            <Text style={s.nextBody}>{n.body}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

export function StepReview({ answers: a, application, editable, go, confirm, setConfirm }: ReviewProps) {
  const top = highest(a);
  const docs = application.documents;
  return (
    <Cols min={300}>
      <View style={s.stack}>
        <Summary icon="person" title="Personal Details" step="personal" editable={editable} go={go}>
          <Item label="Full Name" value={application.fullName} />
          <Item label="Email" value={application.email} />
          <Item label="Phone" value={a.phone ? `${a.dial_code} ${a.phone}` : NONE} />
          <Item label="Country" value={a.country ? countryName(a.country) : NONE} />
        </Summary>
        <Summary icon="book" title="Teaching Profile" step="profile" editable={editable} go={go}>
          <Item label="Short Bio" value={or(a.bio)} />
          <Item label="Subjects" value={or(a.subjects.join(', '))} />
          <Item label="Levels" value={or(labelsOf(LEVELS, a.levels))} />
          <Item label="Teaching Mode" value={or(labelsOf(MODES, a.modes))} />
        </Summary>
        <Summary icon="cap" title="Qualifications" step="qualifications" editable={editable} go={go}>
          <Item label="Highest Qualification" value={or(top?.title ?? '')} />
          <Item label="Institution" value={or(top?.institution ?? '')} />
          <Item label="Year Completed" value={top?.year ? String(top.year) : NONE} />
        </Summary>
        <Summary icon="shield" title="Verification" step="verification" editable={editable} go={go}>
          <Item label="Government ID" value={uploaded(docs, 'government_id')} />
          <Item label="Academic Certificate(s)" value={uploaded(docs, 'academic')} />
          <Item label="Teaching License" value={uploaded(docs, 'teaching_license', true)} />
        </Summary>
        {editable ? (
          <View style={s.confirm}>
            <Text style={s.summaryTitle} accessibilityRole="header">
              Confirm & Submit
            </Text>
            <CheckLine label="I confirm that all the information I have provided is accurate and complete." checked={confirm.accurate} onPress={() => setConfirm({ ...confirm, accurate: !confirm.accurate })}>
              I confirm that all the information I have provided is accurate and complete.
            </CheckLine>
            <CheckLine label="I agree to Maple's Terms of Service and Privacy Policy." checked={confirm.terms} onPress={() => setConfirm({ ...confirm, terms: !confirm.terms })}>
              I agree to Maple&apos;s{' '}
              <Text style={s.link} accessibilityRole="link" onPress={() => router.push('/terms')}>
                Terms of Service
              </Text>{' '}
              and{' '}
              <Text style={s.link} accessibilityRole="link" onPress={() => router.push('/privacy')}>
                Privacy Policy
              </Text>
              .
            </CheckLine>
          </View>
        ) : null}
      </View>
      <Side missing={application.missing} editable={editable} />
    </Cols>
  );
}

const s = StyleSheet.create({
  stack: { gap: Space.md },
  grow: { flex: 1, minWidth: 0, gap: Space.xxs },
  summary: { flexDirection: 'row', gap: Space.md, alignItems: 'flex-start', borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.card, backgroundColor: Maple.surface, padding: Space.lg },
  summaryHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.sm },
  summaryTitle: { ...TypeScale.cardTitle, fontWeight: '700', color: Maple.navy },
  edit: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, minHeight: ControlHeight.compact, paddingHorizontal: Space.sm, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control },
  editHover: { backgroundColor: Maple.subtle },
  editText: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  items: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Space.xl, rowGap: Space.sm, marginTop: Space.xs },
  item: { flexGrow: 1, flexBasis: 140, minWidth: 0 },
  itemLabel: { ...TypeScale.meta, fontWeight: '700', color: Maple.navy },
  itemValue: { ...TypeScale.bodySecondary, color: Maple.body },
  confirm: { gap: Space.sm, borderRadius: Radii.card, backgroundColor: Maple.blueSoft, padding: Space.lg },
  link: { color: Maple.blueText, textDecorationLine: 'underline' },
  side: { gap: Space.md },
  ready: { gap: Space.xs, padding: Space.lg, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.warningSoft },
  readyOk: { alignItems: 'center', backgroundColor: Maple.successSoft },
  readyTitle: { ...TypeScale.sectionTitle, color: Maple.navy },
  readyBody: { ...TypeScale.bodySecondary, color: Maple.body, textAlign: 'center' },
  need: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.xs },
  needText: { ...TypeScale.bodySecondary, color: Maple.body, flexShrink: 1 },
  nextTitle: { ...TypeScale.sectionTitle, color: Maple.navy },
  nextRow: { flexDirection: 'row', gap: Space.sm, alignItems: 'flex-start' },
  nextName: { ...TypeScale.label, fontWeight: '700', color: Maple.navy },
  nextBody: { ...TypeScale.meta, color: Maple.secondary },
});
