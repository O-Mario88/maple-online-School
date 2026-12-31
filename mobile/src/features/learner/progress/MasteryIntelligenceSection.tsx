/**
 * Python-Powered Evidence-Based Mastery Intelligence Section:
 * Shared cleanly across My Progress (/learn/progress) and My Plan (/learn/plan?tab=progress).
 *
 * Implements:
 * - Separate Academic Indicators (Mastery vs Assessment Completion vs Engagement vs Exam Readiness)
 * - Clickable Subject Mastery Matrix (every cell opens supporting evidence & remediation)
 * - Topic Mastery Heatmap with Visual Grid / Accessible Table toggle
 * - Skill Evidence & "How Your Mastery Is Calculated" Drawer + Direct Academic Actions
 * - Explainable Learning Gaps, Recommendations & Non-UNEB Verified Maple Achievements
 */
import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, Button, ErrorText, Grid, Loading, Tap, Type, useShell } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { IconSize, Maple, Radii, Space } from '@/constants/maple';
import { Palette } from '@/constants/palette';
import { subjectHrefFor } from '@/features/learner/subjects/subject-nav';
import {
  formatPct,
  gapCategoryLabel,
  type SkillMasteryNode,
  statusDisplay,
  type SubjectMatrixRow,
} from '@/lib/mastery/mastery';
import { useLearnerMastery } from '@/lib/mastery/queries';

interface DrillSelection {
  subject: SubjectMatrixRow;
  focus: 'assignments' | 'exercises' | 'past_papers' | 'overall';
}

export function MasteryIntelligenceSection() {
  const { wide } = useShell();
  const query = useLearnerMastery();
  const [drill, setDrill] = useState<DrillSelection | null>(null);
  const [selectedSkill, setSelectedSkill] = useState<SkillMasteryNode | null>(null);
  const [heatmapMode, setHeatmapMode] = useState<'grid' | 'table'>('grid');

  if (query.isPending) return <Loading label="Loading Python mastery intelligence" />;
  if (query.isError) {
    return (
      <View style={st.panel}>
        <ErrorText message={query.error.message} />
        <View style={st.row}>
          <Button label="Try Again" variant="secondary" size="compact" onPress={() => void query.refetch()} />
        </View>
      </View>
    );
  }

  const data = query.data;
  if (!data) return null;
  const ind = data.indicators;

  return (
    <View style={st.stack}>
      {data.analytics_pending && data.notice ? (
        <View style={st.noticeBanner}>
          <Icon name="clock" size={IconSize.inline} color={Maple.warningText} />
          <Type role="meta" style={st.grow}>
            {data.notice}
          </Type>
        </View>
      ) : null}

      {/* 1. DISTINCT ACADEMIC INDICATORS (Strictly separated per Part C §5) */}
      {ind ? (
        <Grid min={240}>
          <View style={[st.indCard, st.indMastery]}>
            <View style={st.indHead}>
              <Icon name="target" size={IconSize.inline} color={Maple.blue} />
              <Type role="meta">Academic Mastery</Type>
            </View>
            <Type role="kpi">{formatPct(ind.academic_mastery.overall_pct)}</Type>
            <Type role="meta">
              {`${ind.academic_mastery.mastered_skills}/${ind.academic_mastery.total_skills} skills mastered · ${Math.round(ind.academic_mastery.assessed_coverage_pct)}% assessed`}
            </Type>
          </View>

          <View style={st.indCard}>
            <View style={st.indHead}>
              <Icon name="clipboard" size={IconSize.inline} color={Maple.navy} />
              <Type role="meta">Assessment Evidence</Type>
            </View>
            <Type role="cardTitle">
              {`${ind.assessment_completion.assignments_qualifying}/${ind.assessment_completion.assignments_required} Assignments ≥80%`}
            </Type>
            <Type role="meta">
              {`${ind.assessment_completion.exercises_fully_passed}/${ind.assessment_completion.exercises_required} exercises 100% · ${ind.assessment_completion.past_papers_passed}/${ind.assessment_completion.past_papers_required} papers ≥70%`}
            </Type>
            {ind.assessment_completion.assignments_awaiting_marking > 0 ? (
              <Badge
                label={`${ind.assessment_completion.assignments_awaiting_marking} awaiting marking`}
                tone="info"
              />
            ) : null}
          </View>

          <View style={st.indCard}>
            <View style={st.indHead}>
              <Icon name="book" size={IconSize.inline} color={Maple.successText} />
              <Type role="meta">Examination Readiness</Type>
            </View>
            <Type role="cardTitle">{ind.examination_readiness.label}</Type>
            <Type role="meta" lines={2}>
              {`${ind.examination_readiness.authentic_papers_passed} authentic papers · ${ind.examination_readiness.topic_sets_passed} topic sets passed`}
            </Type>
          </View>

          <View style={st.indCard}>
            <View style={st.indHead}>
              <Icon name="clock" size={IconSize.inline} color={Maple.secondary} />
              <Type role="meta">Learning Engagement</Type>
            </View>
            <Type role="cardTitle">
              {`${ind.learning_engagement.videos_watched} videos · ${ind.learning_engagement.books_opened} books`}
            </Type>
            <Type role="meta" lines={2}>
              {`${ind.learning_engagement.active_study_days} active days · Separate from mastery`}
            </Type>
          </View>
        </Grid>
      ) : null}

      {/* 2. CLICKABLE SUBJECT MASTERY MATRIX (§54 & Spec Table) */}
      <View style={st.panel}>
        <View style={st.panelHead}>
          <View style={st.grow}>
            <Type role="sectionTitle">Subject Mastery Matrix</Type>
            <Type role="meta">
              {`Policy v${data.policy.version}: Assignments ${Math.round(data.policy.assignment_weight * 100)}% (≥${data.policy.assignment_mastery_threshold}%) · Exercises ${Math.round(data.policy.exercise_weight * 100)}% (100% pass) · Past Papers ${Math.round(data.policy.past_paper_weight * 100)}% (≥${data.policy.past_paper_mastery_threshold}%). Tap any cell to inspect evidence.`}
            </Type>
          </View>
          <Badge label={data.analytics_engine ?? 'Python Engine'} tone="accent" />
        </View>

        {data.subject_matrix.length === 0 ? (
          <Type role="bodySecondary">
            Complete an assignment, independent exercise, or past-paper set to populate your Subject Mastery Matrix.
          </Type>
        ) : (
          <View style={st.table}>
            {wide ? (
              <View style={st.tableHeader}>
                <Type role="meta" style={st.colSub}>Subject</Type>
                <Type role="meta" style={st.colNum}>Assignments</Type>
                <Type role="meta" style={st.colNum}>Exercises</Type>
                <Type role="meta" style={st.colNum}>Past Papers</Type>
                <Type role="meta" style={st.colNum}>Mastery</Type>
                <Type role="meta" style={st.colStatus}>Status</Type>
                <Type role="meta" style={st.colNext}>Next Focus</Type>
              </View>
            ) : null}

            {data.subject_matrix.map((row, idx) => {
              const stInfo = statusDisplay(row.status);
              return (
                <View key={row.subject_key} style={[st.tableRow, !wide && st.tableRowStack, idx > 0 && st.rowRule]}>
                  <Tap
                    role="button"
                    label={`Inspect ${row.subject_name} mastery evidence`}
                    onPress={() => setDrill({ subject: row, focus: 'overall' })}
                    style={[st.cellBtn, wide && st.colSub]}
                    hoverStyle={st.hoverSoft}>
                    <Type role="label">{row.subject_name}</Type>
                    <Type role="meta">{`${row.mastered_skills}/${row.total_skills} skills`}</Type>
                  </Tap>

                  <View style={[st.numGroup, wide && st.numGroupWide]}>
                    <Tap
                      role="button"
                      label={`${row.subject_name} assignments ${formatPct(row.assignment_mastery_pct)}`}
                      onPress={() => setDrill({ subject: row, focus: 'assignments' })}
                      style={[st.metricCell, wide && st.colNum]}
                      hoverStyle={st.hoverSoft}>
                      {!wide ? <Type role="meta">Assign.</Type> : null}
                      <Type role="label">{formatPct(row.assignment_mastery_pct)}</Type>
                    </Tap>

                    <Tap
                      role="button"
                      label={`${row.subject_name} exercises ${formatPct(row.exercise_mastery_pct)}`}
                      onPress={() => setDrill({ subject: row, focus: 'exercises' })}
                      style={[st.metricCell, wide && st.colNum]}
                      hoverStyle={st.hoverSoft}>
                      {!wide ? <Type role="meta">Exer.</Type> : null}
                      <Type role="label">{formatPct(row.exercise_mastery_pct)}</Type>
                    </Tap>

                    <Tap
                      role="button"
                      label={`${row.subject_name} past papers ${formatPct(row.past_paper_mastery_pct)}`}
                      onPress={() => setDrill({ subject: row, focus: 'past_papers' })}
                      style={[st.metricCell, wide && st.colNum]}
                      hoverStyle={st.hoverSoft}>
                      {!wide ? <Type role="meta">Papers</Type> : null}
                      <Type role="label">{formatPct(row.past_paper_mastery_pct)}</Type>
                    </Tap>

                    <Tap
                      role="button"
                      label={`${row.subject_name} overall mastery ${formatPct(row.overall_mastery_pct)}`}
                      onPress={() => setDrill({ subject: row, focus: 'overall' })}
                      style={[st.metricCell, st.masteryCell, wide && st.colNum]}
                      hoverStyle={st.hoverSoft}>
                      {!wide ? <Type role="meta">Mastery</Type> : null}
                      <Type role="label">{formatPct(row.overall_mastery_pct)}</Type>
                    </Tap>
                  </View>

                  <View style={wide ? st.colStatus : st.row}>
                    <Badge label={stInfo.label} tone={stInfo.tone} />
                  </View>

                  <View style={wide ? st.colNext : undefined}>
                    <Type role="meta" lines={2}>
                      {row.next_recommended_topic}
                    </Type>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </View>

      {/* 3. TOPIC MASTERY HEATMAP + ACCESSIBLE TABLE ALTERNATIVE (§55) */}
      {data.topics.length > 0 ? (
        <View style={st.panel}>
          <View style={st.panelHead}>
            <View style={st.grow}>
              <Type role="sectionTitle">Topic Mastery Heatmap</Type>
              <Type role="meta">
                Curriculum-aligned mastery across terms — tap any topic to inspect its skill calculation and next step.
              </Type>
            </View>
            <View style={st.modeRow}>
              <Button
                label="Heatmap"
                variant={heatmapMode === 'grid' ? 'primary' : 'secondary'}
                size="compact"
                onPress={() => setHeatmapMode('grid')}
              />
              <Button
                label="Accessible Table"
                variant={heatmapMode === 'table' ? 'primary' : 'secondary'}
                size="compact"
                onPress={() => setHeatmapMode('table')}
              />
            </View>
          </View>

          {heatmapMode === 'grid' ? (
            <Grid min={220}>
              {data.topics.map((t) => {
                const info = statusDisplay(t.status);
                const matchingSkill = data.skills.find((sk) => sk.topic_id === t.topic_id) ?? null;
                return (
                  <Tap
                    key={`${t.subject_key}-${t.topic_id}`}
                    role="button"
                    label={`${t.topic_name}: ${formatPct(t.weighted_mastery_score)}, ${info.label}`}
                    onPress={() => {
                      if (matchingSkill) setSelectedSkill(matchingSkill);
                      else router.push(subjectHrefFor(t.subject_key));
                    }}
                    style={[st.heatCell, heatCellStyle(t.status)]}
                    hoverStyle={st.hoverSoft}>
                    <View style={st.indHead}>
                      <Type role="meta">{t.term}</Type>
                      <Badge label={info.label} tone={info.tone} />
                    </View>
                    <Type role="label" lines={2}>
                      {t.topic_name}
                    </Type>
                    <Type role="meta">
                      {`${formatPct(t.weighted_mastery_score)} · ${t.mastered_skills}/${t.total_skills} skills · ${Math.round(t.assessed_coverage_pct)}% assessed`}
                    </Type>
                  </Tap>
                );
              })}
            </Grid>
          ) : (
            <View style={st.table}>
              {data.topics.map((t, idx) => {
                const info = statusDisplay(t.status);
                const matchingSkill = data.skills.find((sk) => sk.topic_id === t.topic_id) ?? null;
                return (
                  <Tap
                    key={`${t.subject_key}-${t.topic_id}`}
                    role="button"
                    label={`Inspect ${t.topic_name}`}
                    onPress={() => {
                      if (matchingSkill) setSelectedSkill(matchingSkill);
                      else router.push(subjectHrefFor(t.subject_key));
                    }}
                    style={[st.tableRow, idx > 0 && st.rowRule]}
                    hoverStyle={st.hoverSoft}>
                    <View style={st.grow}>
                      <Type role="label">{t.topic_name}</Type>
                      <Type role="meta">{`${t.term} · ${t.assessed_skills}/${t.total_skills} assessed`}</Type>
                    </View>
                    <Type role="label">{formatPct(t.weighted_mastery_score)}</Type>
                    <Badge label={info.label} tone={info.tone} />
                  </Tap>
                );
              })}
            </View>
          )}
        </View>
      ) : null}

      {/* 4. EXPLAINABLE LEARNING GAPS & RECOMMENDATIONS (§44–47) */}
      {data.recommendations.length > 0 ? (
        <View style={st.panel}>
          <View style={st.panelHead}>
            <View style={st.grow}>
              <Type role="sectionTitle">Explainable Learning Gaps & Next Steps</Type>
              <Type role="meta">
                Every recommendation explains why it was chosen, which evidence triggered it, and how to demonstrate improvement.
              </Type>
            </View>
          </View>
          <Grid min={340}>
            {data.recommendations.map((rec) => {
              const gap = data.learning_gaps.find((g) => g.skill_id === rec.skill_id);
              const opens = rec.primary_action === 'notes' || rec.primary_action === 'video' || rec.primary_action === 'practical';
              const skillNode = data.skills.find((sk) => sk.skill_id === rec.skill_id) ?? null;
              return (
                <View key={rec.rec_id} style={st.recCard}>
                  <View style={st.indHead}>
                    <Badge
                      label={gap ? gapCategoryLabel(gap.category) : `Priority ${rec.priority}`}
                      tone={gap?.severity === 'high' ? 'warning' : 'accent'}
                    />
                    <Type role="meta">{`${rec.subject_name} · ~${rec.estimated_minutes} min`}</Type>
                  </View>
                  <Type role="cardTitle">{rec.topic_name}</Type>
                  <Type role="bodySecondary">{rec.why}</Type>
                  <Type role="meta">{`Evidence: ${rec.evidence_summary}`}</Type>
                  <View style={st.stepsList}>
                    {rec.steps.map((step, i) => (
                      <Type key={step} role="meta">
                        {`${i + 1}. ${step}`}
                      </Type>
                    ))}
                  </View>
                  <Type role="meta">{`Demonstrate improvement: ${rec.how_to_demonstrate_improvement}`}</Type>
                  <View style={st.actionRow}>
                    {skillNode ? (
                      <Button
                        label="How Calculated"
                        variant="secondary"
                        size="compact"
                        onPress={() => setSelectedSkill(skillNode)}
                      />
                    ) : null}
                    <Button
                      label={
                        rec.primary_action === 'exercise'
                          ? 'Practise Skill'
                          : rec.primary_action === 'assignment'
                            ? 'Open Assignment'
                            : rec.primary_action === 'past_paper'
                              ? 'Attempt Past Paper'
                              : rec.link && opens
                                ? 'Open'
                                : 'Open Subject Hub'
                      }
                      size="compact"
                      icon="arrowRight"
                      onPress={() => {
                        if (rec.link) router.push(rec.link as Href);
                        else if (rec.primary_action === 'assignment') router.push('/learn/assignments');
                        else if (rec.primary_action === 'past_paper') router.push('/learn/past-papers');
                        else router.push(subjectHrefFor(rec.subject_name));
                      }}
                    />
                  </View>
                </View>
              );
            })}
          </Grid>
        </View>
      ) : null}

      {/* 5. VERIFIED MAPLE ACHIEVEMENTS (§64 — clearly distinct from official UNEB credentials) */}
      {data.achievements.length > 0 ? (
        <View style={st.panel}>
          <View style={st.panelHead}>
            <View style={st.grow}>
              <Type role="sectionTitle">Evidence-Verified Milestones</Type>
              <Type role="meta">
                Maple learning achievements earned from qualifying assessments (distinct from official UNEB qualifications).
              </Type>
            </View>
          </View>
          <Grid min={300}>
            {data.achievements.map((ach) => (
              <View key={ach.achievement_id} style={st.achCard}>
                <View style={st.achIcon}>
                  <Icon name="trophy" size={IconSize.standard} color={Maple.warning} />
                </View>
                <View style={st.grow}>
                  <Type role="label">{ach.title}</Type>
                  <Type role="meta">{ach.description}</Type>
                </View>
              </View>
            ))}
          </Grid>
        </View>
      ) : null}

      {/* SUBJECT EVIDENCE DRILL-DOWN SHEET (opened when clicking any Subject Mastery Matrix cell) */}
      <Sheet
        visible={drill !== null}
        title={drill ? `${drill.subject.subject_name} · Mastery Evidence` : ''}
        onClose={() => setDrill(null)}>
        {drill ? (
          <View style={st.sheetBody}>
            <Type role="bodySecondary">
              {`Showing ${drill.focus === 'overall' ? 'all qualifying mastery evidence' : `${drill.focus.replace('_', ' ')} evidence`} for ${drill.subject.subject_name} (${drill.subject.academic_class || 'Uganda CBC'}).`}
            </Type>
            <View style={st.sheetMetrics}>
              <Badge label={`Assignments: ${formatPct(drill.subject.assignment_mastery_pct)}`} tone="accent" />
              <Badge label={`Exercises: ${formatPct(drill.subject.exercise_mastery_pct)}`} tone="info" />
              <Badge label={`Past Papers: ${formatPct(drill.subject.past_paper_mastery_pct)}`} tone="good" />
              <Badge label={`Mastery: ${formatPct(drill.subject.overall_mastery_pct)}`} tone="accent" />
            </View>

            {data.skills
              .filter((sk) => sk.subject_key === drill.subject.subject_key)
              .map((sk) => (
                <View key={sk.skill_id} style={st.skillBox}>
                  <View style={st.indHead}>
                    <Type role="label" style={st.grow}>
                      {sk.title}
                    </Type>
                    <Badge label={statusDisplay(sk.status).label} tone={statusDisplay(sk.status).tone} />
                  </View>
                  <Type role="meta">{sk.calculation_explanation}</Type>
                  {sk.missed_concepts.length > 0 ? (
                    <Type role="meta">{`Missed concepts: ${sk.missed_concepts.join(' · ')}`}</Type>
                  ) : null}
                  {sk.practical_required ? (
                    <Badge
                      label={sk.practical_verified ? 'Practical competency verified' : 'Practical competency unverified'}
                      tone={sk.practical_verified ? 'good' : 'warning'}
                    />
                  ) : null}
                  <Type role="meta">{`Next step: ${sk.recommended_next_action}`}</Type>
                </View>
              ))}

            <View style={st.actionRow}>
              <Button
                label="Open Subject Hub"
                size="compact"
                icon="layers"
                onPress={() => {
                  const name = drill.subject.subject_name;
                  setDrill(null);
                  router.push(subjectHrefFor(name));
                }}
              />
              <Button
                label="Assignments"
                variant="secondary"
                size="compact"
                onPress={() => {
                  setDrill(null);
                  router.push('/learn/assignments');
                }}
              />
              <Button
                label="Past Papers"
                variant="secondary"
                size="compact"
                onPress={() => {
                  setDrill(null);
                  router.push('/learn/past-papers');
                }}
              />
            </View>
          </View>
        ) : null}
      </Sheet>

      {/* SKILL DETAIL & "HOW YOUR MASTERY IS CALCULATED" SHEET (§50–51) */}
      <Sheet
        visible={selectedSkill !== null}
        title={selectedSkill ? `${selectedSkill.title} · Mastery Calculation` : ''}
        onClose={() => setSelectedSkill(null)}>
        {selectedSkill ? (
          <View style={st.sheetBody}>
            <View style={st.indHead}>
              <Type role="meta">{`${selectedSkill.subject_name} · ${selectedSkill.term} · ${selectedSkill.topic_name}`}</Type>
              <Badge
                label={statusDisplay(selectedSkill.status).label}
                tone={statusDisplay(selectedSkill.status).tone}
              />
            </View>
            <View style={st.formulaBox}>
              <Type role="label">How Your Mastery Is Calculated</Type>
              <Type role="bodySecondary">{selectedSkill.calculation_explanation}</Type>
            </View>
            <View style={st.sheetMetrics}>
              <Badge
                label={`Assignments: ${selectedSkill.assignments.qualifying_mastery}/${selectedSkill.assignments.required} ≥80%`}
                tone="accent"
              />
              <Badge
                label={`Exercises: ${selectedSkill.exercises.qualifying_mastery}/${selectedSkill.exercises.required} 100% pass`}
                tone="info"
              />
              <Badge
                label={`Past Papers: ${selectedSkill.past_papers.qualifying_mastery}/${selectedSkill.past_papers.required} ≥70%`}
                tone="good"
              />
            </View>
            {selectedSkill.assignments.awaiting_marking > 0 ? (
              <Type role="meta">
                {`${selectedSkill.assignments.awaiting_marking} assignment(s) submitted and awaiting teacher marking (never counted as failed).`}
              </Type>
            ) : null}
            {ind ? (
              <View style={st.skillBox}>
                <Type role="label">Learning Engagement (Separate from Mastery)</Type>
                <Type role="meta">
                  {`Books & notes opened: ${ind.learning_engagement.books_opened} · Videos watched: ${ind.learning_engagement.videos_watched} · Active study time: ${Math.round(ind.learning_engagement.study_minutes / 60)}h ${ind.learning_engagement.study_minutes % 60}m`}
                </Type>
                <Type role="meta">
                  Resource engagement builds understanding and updates Learning Engagement, but only qualifying assessments increase Academic Mastery.
                </Type>
              </View>
            ) : null}
            {selectedSkill.qualification_reasons.length > 0 ? (
              <View style={st.stepsList}>
                <Type role="label">Remaining Mastery Requirements</Type>
                {selectedSkill.qualification_reasons.map((r) => (
                  <Type key={r} role="meta">
                    {`• ${r}`}
                  </Type>
                ))}
              </View>
            ) : null}
            <View style={st.actionRow}>
              <Button
                label="Read Notes (A4)"
                variant="secondary"
                size="compact"
                icon="book"
                onPress={() => {
                  const name = selectedSkill.subject_name;
                  setSelectedSkill(null);
                  router.push(subjectHrefFor(name));
                }}
              />
              <Button
                label="Practise Skill"
                size="compact"
                icon="edit"
                onPress={() => {
                  const name = selectedSkill.subject_name;
                  setSelectedSkill(null);
                  router.push(subjectHrefFor(name, { tab: 'exercises' }));
                }}
              />
              <Button
                label="Past Papers"
                variant="secondary"
                size="compact"
                onPress={() => {
                  setSelectedSkill(null);
                  router.push('/learn/past-papers');
                }}
              />
            </View>
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}

function heatCellStyle(status: SkillMasteryNode['status']) {
  switch (status) {
    case 'mastered':
      return st.heatMastered;
    case 'proficient':
      return st.heatProficient;
    case 'developing':
      return st.heatDeveloping;
    case 'mastery_evidence_incomplete':
    case 'foundational':
      return st.heatWarning;
    default:
      return st.heatNeutral;
  }
}

const st = StyleSheet.create({
  stack: { gap: Space.md },
  grow: { flex: 1, minWidth: 0, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    padding: Space.sm,
    borderRadius: Radii.card,
    backgroundColor: Maple.warningSoft,
    borderWidth: 1,
    borderColor: Palette.amber200,
  },
  indCard: {
    flexGrow: 1,
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.card,
    padding: Space.sm,
    gap: Space.xxs,
  },
  indMastery: {
    backgroundColor: Maple.blueSoft,
    borderColor: Maple.blueLine,
  },
  indHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.xs, flexWrap: 'wrap' },
  panel: {
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.panel,
    padding: Space.md,
    gap: Space.sm,
  },
  panelHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Space.sm,
  },
  modeRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  table: { gap: 0 },
  tableHeader: {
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
  tableRowStack: { flexDirection: 'column', alignItems: 'stretch', gap: Space.xs, paddingVertical: Space.sm },
  rowRule: { borderTopWidth: 1, borderTopColor: Maple.border },
  colSub: { flex: 1.2, minWidth: 130 },
  colNum: { flex: 0.72, minWidth: 72, alignItems: 'center' },
  colStatus: { flex: 0.9, minWidth: 105 },
  colNext: { flex: 1.4, minWidth: 140 },
  numGroup: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  numGroupWide: { flex: 2.9, flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  cellBtn: { paddingVertical: Space.xxs, paddingHorizontal: Space.xs, borderRadius: Radii.control },
  metricCell: {
    paddingVertical: Space.xs,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.surface,
    borderWidth: 1,
    borderColor: Maple.border,
    alignItems: 'center',
  },
  masteryCell: { backgroundColor: Maple.blueSoft, borderColor: Maple.blueLine },
  heatCell: {
    flexGrow: 1,
    padding: Space.sm,
    borderRadius: Radii.card,
    borderWidth: 1,
    gap: Space.xxs,
  },
  heatMastered: { backgroundColor: Maple.successSoft, borderColor: Palette.green200 },
  heatProficient: { backgroundColor: Maple.blueSoft, borderColor: Maple.blueLine },
  heatDeveloping: { backgroundColor: Palette.blue100, borderColor: Maple.border },
  heatWarning: { backgroundColor: Maple.warningSoft, borderColor: Palette.amber200 },
  heatNeutral: { backgroundColor: Maple.surface, borderColor: Maple.border },
  recCard: {
    flexGrow: 1,
    padding: Space.md,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    gap: Space.xs,
  },
  stepsList: { gap: Space.xxs, paddingTop: Space.xxs },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs, paddingTop: Space.xs },
  achCard: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    padding: Space.sm,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Palette.amber200,
    backgroundColor: Maple.warningSoft,
  },
  achIcon: {
    width: Space.xxl,
    height: Space.xxl,
    borderRadius: Radii.card,
    backgroundColor: Maple.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetBody: { gap: Space.sm },
  sheetMetrics: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  formulaBox: {
    padding: Space.sm,
    borderRadius: Radii.card,
    backgroundColor: Maple.blueSoft,
    borderWidth: 1,
    borderColor: Maple.blueLine,
    gap: Space.xxs,
  },
  skillBox: {
    padding: Space.sm,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    gap: Space.xxs,
  },
  hoverSoft: { backgroundColor: Maple.blueSoft },
});
