/**
 * Correct assessment: the released marks beside the corrected ones, why they changed, and what is recalculated.
 * A correction never replaces the assessment it corrects: it is recorded as a new version with who made it and why.
 */
import { useState } from 'react';
import { Text, View } from 'react-native';

import { ui } from '@/features/learner/activity/page-style';
import { PageButton, TextBox } from '@/features/learner/activity/parts';

import { AFFECTED_RECORDS, type AssessmentView, canConfirmCorrection, CORRECTION_REASONS, correctionOf, type LearnerWork, type Level, levelLabel, levelsChanged, signed } from './marking-page';
import { DataTable, Drawer, Facts, Inner, LevelChoice, MarkBox, marksTyped, Part, SelectBox } from './marking-parts';
import type { MarkingPageState } from './useMarkingPage';

const REASONS = CORRECTION_REASONS.map((r) => ({ key: r, label: r }));
const EXPLANATION_LIMIT = 600;
const out = (marks: number | null, max: number) => `${marks ?? '–'}/${max}`;
const pct = (n: number | null) => (n === null ? '–' : `${n}%`);

interface CorrectDrawerProps {
  readonly s: MarkingPageState;
  readonly work: LearnerWork;
  readonly assessment: AssessmentView;
}

export function CorrectDrawer({ s, work, assessment }: CorrectDrawerProps) {
  const [reason, setReason] = useState('');
  const [typed, setTyped] = useState<readonly string[]>(() => assessment.criteria.map((c) => String(c.marks ?? '')));
  const [levels, setLevels] = useState<readonly (Level | null)[]>(() => assessment.criteria.map((c) => c.level));
  const [explanation, setExplanation] = useState('');
  const [previewing, setPreviewing] = useState(false);
  const marks = assessment.criteria.map((c, i) => marksTyped(typed[i], c.max));
  const preview = correctionOf(assessment.criteria, marks);
  const whole = marks.every((m) => m !== null) && levels.every((l) => l !== null);
  const relevelled = assessment.criteria.filter((c, i) => (levels[i] ?? null) !== c.level).map((c) => [c.name, `${levelLabel(c.level)} → ${levelLabel(levels[assessment.criteria.indexOf(c)] ?? null)}`] as const);
  const changed = preview.changed || levelsChanged(assessment.criteria, levels);
  const ready = whole && canConfirmCorrection({ reason, explanation, changed });
  const close = () => s.setDrawer(null);
  const confirm = async () => {
    await s.actions.correct({ reason, explanation: explanation.trim(), marks: marks.map((m) => m ?? 0), levels: levels.map((l) => l ?? 'further_practice') });
    close();
  };
  const missing = !whole ? 'Give every criterion a whole mark it can carry and a level.' : !changed ? 'Change at least one mark or level.' : reason === '' ? 'Choose the reason for the correction.' : explanation.trim() === '' ? 'Explain the correction. Every correction needs an explanation.' : '';
  const footer = previewing ? (
    <>
      <PageButton look="quiet" label="Back" onPress={() => setPreviewing(false)} />
      <PageButton label="Confirm Correction" disabled={!ready} onPress={confirm} />
    </>
  ) : (
    <>
      <PageButton look="quiet" label="Cancel" onPress={close} />
      <PageButton label="Preview Changes" disabled={!ready} onPress={() => setPreviewing(true)} />
    </>
  );
  const summary = (
    <Part title="Correction summary">
      <DataTable
        says="The marks and percentage before and after the correction"
        columns={['Measure', 'Original', 'Revised']}
        rows={[
          ['Marks', out(preview.original.marks, preview.max), out(preview.revised.marks, preview.max)],
          ['Percentage', pct(preview.original.percent), pct(preview.revised.percent)],
          ['Difference', '', preview.points === 0 ? '—' : `${signed(preview.points)} percentage points`],
        ]}
      />
    </Part>
  );
  return (
    <Drawer visible title="Correct assessment" subtitle={`${work.row.name} — ${s.view.title}`} onClose={close} footer={footer}>
      {previewing ? (
        <>
          {summary}
          {relevelled.length > 0 ? (
            <Part title="Competency levels">
              <Facts items={relevelled} />
            </Part>
          ) : null}
          <Part title="Reason for correction">
            <Facts items={[['Reason', reason], ['Teacher’s explanation', explanation.trim()]]} />
          </Part>
          <Part title="Affected records" note="These are recalculated when you confirm. The original assessment and the learner’s submission are kept, and reports already issued keep their versions.">
            <Inner>
              {(assessment.affected ?? AFFECTED_RECORDS).map((r) => (
                <Text key={r} style={ui.text}>{`•  ${r}`}</Text>
              ))}
            </Inner>
          </Part>
        </>
      ) : (
        <>
          <Part title="Current assessment">
            <Facts
              items={[
                ['Current score', out(preview.original.marks, preview.max)],
                ['Percentage', pct(preview.original.percent)],
                ['Assessment status', assessment.released ? 'Released' : 'Not released'],
                ['Originally assessed by', assessment.assessedBy],
                ['Assessment version', String(assessment.version)],
              ]}
            />
          </Part>
          <Part title="Reason for correction">
            <SelectBox label="Reason for correction" value={reason} options={REASONS} onChange={setReason} />
          </Part>
          <Part title="Edit assessment">
            <DataTable
              says="Each criterion’s original and corrected marks"
              columns={['Criterion', 'Original', 'Corrected', 'Difference']}
              flex={[13, 6.8, 8.4, 8.6]}
              tight
              rows={preview.rows.map((r, i) => [
                r.name,
                out(r.original, r.max),
                <MarkBox key="box" label={`Corrected marks for ${r.name}`} value={typed[i]} max={r.max} onChange={(text) => setTyped(typed.map((t, at) => (at === i ? text : t)))} />,
                signed(r.difference),
              ])}
              total={['Total', out(preview.original.marks, preview.max), out(preview.revised.marks, preview.max), signed((preview.revised.marks ?? 0) - (preview.original.marks ?? 0))]}
            />
          </Part>
          {summary}
          <Part title="Competency assessment" note="The level on each criterion. Change one only where the original level was wrong.">
            <Inner flush>
              {assessment.criteria.map((c, i) => (
                <View key={c.name} style={i > 0 && ui.line}>
                  <LevelChoice name={c.name} outcome={c.outcome} value={levels[i] ?? null} onChange={(level) => setLevels(levels.map((l, at) => (at === i ? level : l)))} />
                </View>
              ))}
            </Inner>
          </Part>
          <Part title="Teacher’s explanation">
            <TextBox label="Teacher’s explanation" hideLabel tall value={explanation} onChangeText={setExplanation} maxLength={EXPLANATION_LIMIT} placeholder="What the original assessment missed, and why the marks change." />
            {missing ? <Text style={ui.quiet}>{missing}</Text> : null}
          </Part>
          <View>
            <Text style={ui.quiet}>A correction puts right an error in the original assessment. Work the learner does afterwards is assessed as its own reassessment.</Text>
          </View>
        </>
      )}
    </Drawer>
  );
}
