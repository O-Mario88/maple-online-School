/**
 * Teacher Student Academic Intelligence & Structured Intervention Card (§38–50):
 * Compares learning effort against demonstrated mastery so teachers can distinguish
 * students who need an alternative explanation from those facing access barriers,
 * and assign a tracked intervention requiring independent reassessment.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, Button, Grid, Type } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { IconSize, Maple, Radii, Space } from '@/constants/maple';
import { Palette } from '@/constants/palette';
import {
  formatMinutes,
  publishedWords,
  useCreateIntervention,
  useTeacherSupportCase,
} from '@/lib/mastery/collaborative';
import { toast } from '@/lib/toast';

/** The support case for the learner chosen on the board; the design build shows its sample case. */
export function TeacherSupportCasePanel({ learnerId }: { learnerId?: number }) {
  const query = useTeacherSupportCase(learnerId);
  const create = useCreateIntervention();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [assigned, setAssigned] = useState(false);

  const data = query.data;
  if (query.isError) {
    return (
      <View style={st.panel}>
        <Type role="bodySecondary">Couldn’t load this learner’s support case. Please try again.</Type>
      </View>
    );
  }
  if (!data) return null;
  const eng = data.engagement;
  const profile = data.support_profile;
  const actions = profile?.recommended_actions ?? [];
  const mastery = data.topic_mastery_pct === null ? 'Not assessed' : `${data.topic_mastery_pct}%`;
  const heading = data.topic_name ? `${data.learner_name} · ${data.topic_name}` : data.learner_name;

  const handleAssign = () => {
    create.mutate(
      {
        learner_id: data.learner_id,
        subject_key: data.subject_name.toLowerCase(),
        title: `${data.subject_name}: ${data.topic_name} Targeted Support`,
        objective: `Lift independent exercise & past-paper mastery in ${data.topic_name} to ≥75%.`,
        support_activities: actions,
        baseline_mastery_pct: data.topic_mastery_pct ?? 0,
        parent_summary: `${data.learner_name} has been given extra guided practice in ${data.subject_name}${data.topic_name ? `, on ${data.topic_name}` : ''}. Please ask them to show you what they are working on.`,
        ...(data.topic_id ? { topic_id: data.topic_id } : {}),
      },
      {
        onSuccess: (done) => {
          setAssigned(true);
          setSheetOpen(false);
          toast(publishedWords(data.learner_name, done));
        },
        onError: (e) => toast(e.message),
      },
    );
  };

  return (
    <View style={st.panel}>
      <View style={st.head}>
        <View style={st.iconTile}>
          <Icon name="target" size={IconSize.standard} color={Maple.blue} />
        </View>
        <View style={st.grow}>
          <Type role="eyebrow">{`LEARNER SUPPORT CASE · ${data.subject_name.toUpperCase()}`}</Type>
          <Type role="sectionTitle">{heading}</Type>
          <Type role="meta">
            {profile
              ? `${data.academic_class} · Effort vs Mastery Support Profile (Situation ${profile.situation})`
              : `${data.academic_class} · Effort vs Mastery Support Profile`}
          </Type>
        </View>
        <Badge
          label={assigned ? 'Intervention Assigned' : 'Needs Support'}
          tone={assigned ? 'good' : 'warning'}
        />
        <Button
          label={assigned ? 'View Intervention' : 'Create Intervention'}
          size="compact"
          icon="plus"
          onPress={() => setSheetOpen(true)}
        />
      </View>

      {/* Evidence vs Engagement Grid (strictly separated) */}
      <Grid min={160}>
        <MetricBox label="Topic Mastery" value={mastery} highlight />
        <MetricBox label="Active Study Time" value={formatMinutes(eng.active_study_minutes)} />
        <MetricBox label="Videos Completed" value={`${eng.videos_completed}/${eng.videos_total}`} />
        <MetricBox label="Live Classes" value={`${eng.live_classes_attended}/${eng.live_classes_eligible}`} />
        <MetricBox label="Exercises 100% Pass" value={`${eng.exercises_fully_passed}/${eng.exercises_required}`} />
        <MetricBox label="Assignments ≥80%" value={`${eng.assignments_qualifying}/${eng.assignments_required}`} />
      </Grid>

      <View style={st.analysisBox}>
        {profile ? (
          <>
            <Type role="label">{`Python Analysis · ${profile.label}`}</Type>
            <Type role="bodySecondary">{profile.interpretation}</Type>
            {actions.map((step, i) => (
              <Type key={step} role="meta">{`${i + 1}. ${step}`}</Type>
            ))}
          </>
        ) : (
          <>
            <Type role="label">Python Analysis</Type>
            <Type role="bodySecondary">The analysis isn’t available right now. The figures above are up to date.</Type>
          </>
        )}
      </View>

      <Sheet
        visible={sheetOpen}
        title={`Create Intervention · ${data.learner_name}`}
        onClose={() => setSheetOpen(false)}>
        <View style={st.sheetBody}>
          <Type role="bodySecondary">
            {`Baseline topic mastery: ${mastery}. Completing support activities alone will NOT close this gap — an independent reassessment is required to verify improvement.`}
          </Type>
          <View style={st.analysisBox}>
            <Type role="label">Planned Support Activities</Type>
            {actions.map((a, i) => (
              <Type key={a} role="meta">{`${i + 1}. ${a}`}</Type>
            ))}
          </View>
          <Type role="meta">
            Visibility: Learner receives activities in My Plan; verified parent receives an encouraging summary (private teacher notes remain hidden).
          </Type>
          <View style={st.actions}>
            <Button label="Cancel" variant="secondary" size="compact" onPress={() => setSheetOpen(false)} />
            <Button
              label={create.isPending ? 'Assigning…' : 'Publish Intervention'}
              size="compact"
              disabled={assigned || create.isPending}
              onPress={handleAssign}
            />
          </View>
        </View>
      </Sheet>
    </View>
  );
}

function MetricBox({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  return (
    <View style={[st.metric, highlight && st.metricHighlight]}>
      <Type role="meta">{label}</Type>
      <Type role="cardTitle">{value}</Type>
    </View>
  );
}

const st = StyleSheet.create({
  panel: {
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.panel,
    padding: Space.md,
    gap: Space.sm,
  },
  head: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.sm },
  iconTile: {
    width: Space.xxl,
    height: Space.xxl,
    borderRadius: Radii.card,
    backgroundColor: Maple.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grow: { flex: 1, minWidth: 200, gap: 2 },
  metric: {
    flexGrow: 1,
    padding: Space.sm,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    gap: Space.xxs,
  },
  metricHighlight: {
    backgroundColor: Maple.warningSoft,
    borderColor: Palette.amber200,
  },
  analysisBox: {
    padding: Space.sm,
    borderRadius: Radii.card,
    backgroundColor: Maple.blueSoft,
    borderWidth: 1,
    borderColor: Maple.blueLine,
    gap: Space.xxs,
  },
  sheetBody: { gap: Space.sm },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Space.xs },
});
