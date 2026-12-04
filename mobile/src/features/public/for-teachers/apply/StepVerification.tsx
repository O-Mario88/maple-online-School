/**
 * Step 4, Verification (Dec 2026 reference 31): a government ID and an academic certificate are needed,
 * a teaching licence is optional. The reference's short verification video is left out: Maple keeps no
 * video for an application.
 */
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import type { IconName } from '@/lib/icons';

import type { DocumentKind } from './application';
import { Cols, DocumentRows, IconTile, UploadTile } from './FormParts';
import type { StepProps } from './step-props';

interface Proof {
  kind: DocumentKind;
  icon: IconName;
  title: string;
  body: string;
  upload: string;
  required: boolean;
  checks: readonly string[];
}

const PROOFS: readonly Proof[] = [
  {
    kind: 'government_id',
    icon: 'ticket',
    title: 'Identity Verification',
    body: "Verify your legal identity with a government-issued ID (National ID, Passport or Driver's License).",
    upload: 'Upload Government ID',
    required: true,
    checks: ['Clear and readable', 'Shows your full name', 'Not expired'],
  },
  {
    kind: 'academic',
    icon: 'cap',
    title: 'Academic Credentials',
    body: 'Upload your highest academic qualification (e.g., Degree, Diploma, or Certificate).',
    upload: 'Upload Academic Certificate(s)',
    required: true,
    checks: ['Certificate or transcript', 'Shows institution and award', 'Clear and complete'],
  },
  {
    kind: 'teaching_license',
    icon: 'award',
    title: 'Teaching License / Registration',
    body: 'Upload your teaching license or professional registration (if applicable in your country).',
    upload: 'Upload Teaching License',
    required: false,
    checks: ['Valid or recent', 'Shows registration number', 'Clear and readable'],
  },
];

export function StepVerification({ application, uploads }: StepProps) {
  return (
    <View style={s.stack}>
      {PROOFS.map((p) => (
        <View key={p.kind} style={s.card}>
          <Cols min={260}>
            <View style={s.about}>
              <IconTile icon={p.icon} />
              <View style={s.grow}>
                <View style={s.titleRow}>
                  <Text style={s.title} accessibilityRole="header">
                    {p.title}
                    {p.required ? <Text style={s.star}> *</Text> : null}
                  </Text>
                  <Text style={[s.badge, !p.required && s.badgeQuiet]}>{p.required ? 'Required' : 'Optional'}</Text>
                </View>
                <Text style={s.body}>{p.body}</Text>
              </View>
            </View>
            <View style={s.upload}>
              <UploadTile title={p.upload} busy={uploads.busy === p.kind} onPress={uploads.pick ? () => uploads.pick?.(p.kind) : undefined} />
              <DocumentRows docs={application.documents.filter((d) => d.kind === p.kind)} onRemove={uploads.remove} />
            </View>
            <View style={s.checks}>
              {p.checks.map((c) => (
                <View key={c} style={s.check}>
                  <Icon name="check" size={IconSize.inline} color={Maple.success} />
                  <Text style={s.checkText}>{c}</Text>
                </View>
              ))}
            </View>
          </Cols>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  stack: { gap: Space.md },
  grow: { flex: 1, minWidth: 0, gap: Space.xxs },
  card: { borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.card, backgroundColor: Maple.surface, padding: Space.lg },
  about: { flexDirection: 'row', gap: Space.md, alignItems: 'flex-start' },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.xs },
  title: { ...TypeScale.cardTitle, fontWeight: '700', color: Maple.navy },
  star: { color: Maple.error },
  badge: { ...TypeScale.meta, fontWeight: '600', color: Maple.blueText, backgroundColor: Maple.blueSoft, borderRadius: Radii.control, paddingHorizontal: Space.xs },
  badgeQuiet: { color: Maple.secondary, backgroundColor: Maple.subtle },
  body: { ...TypeScale.bodySecondary, color: Maple.body },
  upload: { gap: Space.xs },
  checks: { gap: Space.xs, justifyContent: 'center', padding: Space.md, borderRadius: Radii.card, backgroundColor: Maple.canvas },
  check: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  checkText: { ...TypeScale.bodySecondary, color: Maple.body },
});
