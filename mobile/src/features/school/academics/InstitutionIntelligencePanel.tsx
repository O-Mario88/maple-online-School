/**
 * Institutional Academic Intelligence Centre Panel (§59–66, §76, §100):
 * Aggregates strictly enrolled school learners (never independent learners), shows
 * denominators and evidence coverage alongside every percentage, and tracks school-wide
 * intervention effectiveness.
 */
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, Grid, Type } from '@/components/ui';
import { IconSize, Maple, Radii, Space } from '@/constants/maple';
import { formatPct } from '@/lib/mastery/mastery';
import { useInstitutionIntelligence } from '@/lib/mastery/collaborative';

export function InstitutionIntelligencePanel() {
  const query = useInstitutionIntelligence();
  const data = query.data;
  if (!data) return null;

  return (
    <View style={st.panel}>
      <View style={st.head}>
        <View style={st.iconTile}>
          <Icon name="chart" size={IconSize.standard} color={Maple.blue} />
        </View>
        <View style={st.grow}>
          <Type role="eyebrow">ACADEMIC INTELLIGENCE CENTRE</Type>
          <Type role="sectionTitle">School Mastery, Coverage & Intervention Oversight</Type>
          <Type role="meta">
            Enrolled school learners only — missing assessment evidence is reported separately and never treated as zero.
          </Type>
        </View>
        <Badge label="Independent Learners Excluded" tone="accent" />
      </View>

      <Grid min={180}>
        <KpiBox label="Enrolled Learners" value={String(data.enrolled_learners)} sub={`${data.learners_with_sufficient_evidence} with sufficient evidence`} />
        <KpiBox label="Evidence Coverage" value={`${Math.round(data.evidence_coverage_pct)}%`} sub="Required assessments marked" />
        <KpiBox label="School Mastery Avg" value={formatPct(data.average_mastery_pct)} sub="Across assessed cohorts" />
        <KpiBox label="Live Attendance" value={formatPct(data.average_attendance_pct)} sub="Eligible scheduled classes" />
        <KpiBox label="Active Interventions" value={String(data.active_interventions)} sub={`${data.interventions_showing_improvement} showing reassessment gain`} />
      </Grid>

      <View style={st.table}>
        <View style={st.tableHead}>
          <Type role="meta" style={st.colMain}>Class · Subject</Type>
          <Type role="meta" style={st.colNum}>Assessed</Type>
          <Type role="meta" style={st.colNum}>Coverage</Type>
          <Type role="meta" style={st.colNum}>Mastery</Type>
          <Type role="meta" style={st.colNum}>Interventions</Type>
        </View>
        {data.class_subject_breakdown.map((row, idx) => (
          <View key={`${row.class_name}-${row.subject_name}`} style={[st.tableRow, idx > 0 && st.rowRule]}>
            <View style={st.colMain}>
              <Type role="label">{`${row.class_name} · ${row.subject_name}`}</Type>
            </View>
            <Type role="meta" style={st.colNum}>{`${row.assessed_count}/${row.enrolled_count}`}</Type>
            <Type role="meta" style={st.colNum}>{`${Math.round(row.evidence_coverage_pct)}%`}</Type>
            <View style={st.colNum}>
              <Badge
                label={row.cohort_suppressed ? 'Cohort < min' : formatPct(row.average_mastery_pct)}
                tone={
                  row.cohort_suppressed
                    ? 'neutral'
                    : (row.average_mastery_pct ?? 0) >= 75
                      ? 'good'
                      : 'warning'
                }
              />
            </View>
            <Type role="label" style={st.colNum}>{String(row.active_interventions)}</Type>
          </View>
        ))}
      </View>

      <View style={st.privacyRow}>
        <Icon name="lock" size={IconSize.inline - 2} color={Maple.secondary} />
        <Type role="meta" style={st.grow}>
          {`Tenant isolation active: cohort suppression threshold ≥${data.privacy_boundary.min_cohort_size} learners; independent Maple learners are never included in school aggregates.`}
        </Type>
      </View>
    </View>
  );
}

function KpiBox({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <View style={st.kpi}>
      <Type role="meta">{label}</Type>
      <Type role="kpi">{value}</Type>
      <Type role="meta">{sub}</Type>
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
  kpi: {
    flexGrow: 1,
    padding: Space.sm,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    gap: 2,
  },
  table: { gap: 0 },
  tableHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    paddingBottom: Space.xs,
    borderBottomWidth: 1,
    borderBottomColor: Maple.border,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    paddingVertical: Space.xs,
  },
  rowRule: { borderTopWidth: 1, borderTopColor: Maple.border },
  colMain: { flex: 1.8, minWidth: 140 },
  colNum: { flex: 0.9, minWidth: 72, alignItems: 'flex-start' },
  privacyRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
});
