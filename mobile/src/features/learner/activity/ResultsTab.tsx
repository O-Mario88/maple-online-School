/**
 * Results & Feedback: the score, how each line of the marking guide was marked with the teacher's note, the working
 * to look at again, and beside them the teacher's words, the learner's reflection and what comes next. These are the
 * results of this one activity, as the teacher marked it.
 */
import { type ReactNode, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { useKeptText } from '@/lib/work/kept-words';

import { type Results, rowChip, scoreOf } from './activity-page';
import { ui } from './page-style';
import { Chip, PageButton, PageCard, Ring, TextBox, useNarrow } from './parts';
import type { ActivityPageState } from './useActivityPage';

const RING = 132;
const RING_LINE = 12;

function Score({ s, total }: { s: ActivityPageState; total: { score: number; max: number; percent: number } }) {
  const { percent } = total;
  const left = total.max - total.score;
  const narrow = useNarrow();
  return (
    <View style={[ui.card, ui.cardWide, styles.score]}>
      <View style={styles.ringSide}>
        <Ring percent={percent} size={RING} line={RING_LINE} color={Maple.success} says={`${percent} percent`} big />
      </View>
      {narrow ? null : <View style={styles.scoreRule} />}
      <View style={[ui.stackTight, styles.scoreText]}>
        <Text style={ui.text}>Your score</Text>
        <Text style={styles.marks}>{`${total.score} / ${total.max}`}</Text>
        <View style={[ui.line, styles.scoreLine]} />
        <Text style={ui.text}>{left > 0 ? `${left} ${left === 1 ? 'mark' : 'marks'} to improve` : 'Full marks'}</Text>
        <View style={styles.marked}>
          <PageButton label="View marked work" icon="doc" look="quiet" onPress={() => s.setTab('activity')} />
        </View>
      </View>
    </View>
  );
}

function Breakdown({ s, results }: { s: ActivityPageState; results: Results }) {
  const narrow = useNarrow();
  // A criterion with no marks shows the level the teacher gave, which needs the wider column; where the work was
  // marked by level alone the column is headed for what it holds.
  const byLevel = results.breakdown.some((row) => row.marks === null);
  const heading = results.breakdown.every((row) => row.marks === null) ? 'Level' : 'Marks';
  // On a phone a level is too wide to sit beside the criterion's name, so it takes the line under it.
  const stacked = narrow && byLevel;
  const column = stacked ? styles.levelStacked : byLevel ? styles.level : styles.mark;
  return (
    <PageCard title="Mark breakdown" icon="clipboard" wide>
      <View style={styles.table} accessibilityRole="summary" accessibilityLabel="Mark breakdown">
        <View style={[styles.tr, styles.headRow]}>
          <Text style={[styles.th, styles.name]}>Criterion</Text>
          <Text style={[styles.th, column]}>{heading}</Text>
          {narrow ? null : <Text style={[styles.th, styles.note]}>Teacher’s notes</Text>}
        </View>
        {results.breakdown.map((row) => (
          <View key={row.name} style={[styles.tr, ui.line, narrow && styles.trNarrow]}>
            <Text style={[ui.label, stacked ? styles.noteNarrow : styles.name]}>{row.name}</Text>
            <View style={column}>
              <Chip {...rowChip(row)} />
            </View>
            <Text style={[ui.text, narrow ? styles.noteNarrow : styles.note]}>{row.note}</Text>
          </View>
        ))}
      </View>
      {results.review ? (
        <View style={styles.review}>
          <View style={ui.titleRow}>
            <Icon name="book" size={24} color={Maple.blue} />
            <Text style={ui.title}>{results.review.title}</Text>
          </View>
          <View style={ui.between}>
            <View style={[ui.stackTight, styles.reviewText]}>
              <Text style={ui.label}>{results.review.context}</Text>
              <Text style={styles.reviewLine}>{results.review.line}</Text>
            </View>
            {s.view.partTwo ? (
              <Tap onPress={() => s.setTab('part2')} label="See full working" role="link" style={styles.working}>
                <Text style={[ui.link, styles.underlined]}>See full working</Text>
                <Icon name="arrowRight" size={16} color={Maple.blueText} />
              </Tap>
            ) : null}
          </View>
        </View>
      ) : null}
      {s.view.status === 'returned' && s.view.editable ? (
        <View style={ui.wrap}>
          <PageButton label="Improve your work" icon="edit" onPress={() => s.setTab('activity')} />
        </View>
      ) : null}
    </PageCard>
  );
}

export function ResultsTab({ s, results }: { s: ActivityPageState; results: Results }) {
  const total = scoreOf(results);
  return (
    <>
      {total ? <Score s={s} total={total} /> : null}
      <Breakdown s={s} results={results} />
    </>
  );
}

/** The learner's reflection after marking: the teacher's question, answered once the work is back. */
function ReflectionCard({ s, results }: { s: ActivityPageState; results: Results }) {
  const [text, setText] = useKeptText(`activity.${s.view.subjectKey}.${s.view.ref}.reflection`, results.reflection);
  const [kept, setKept] = useState(false);
  const [failed, setFailed] = useState('');
  const save = async () => {
    setFailed('');
    try {
      await s.actions.reflect(text.trim());
      setKept(true);
    } catch (e) {
      setFailed(e instanceof Error && e.message ? e.message : 'Not saved. Check your connection and try again.');
    }
  };
  return (
    <PageCard title="Your reflection" icon="edit">
      <TextBox
        label={results.reflectionPrompt}
        placeholder="Write your reflection..."
        tall
        value={text}
        onChangeText={(next) => {
          setText(next);
          setKept(false);
        }}
      />
      {failed ? (
        <Text style={ui.error} accessibilityLiveRegion="polite">
          {failed}
        </Text>
      ) : null}
      <View style={ui.between}>
        <View style={ui.grow}>
          <PageButton label="Save reflection" look="quiet" block disabled={!text.trim()} onPress={save} />
        </View>
        {kept ? (
          <View style={ui.row} accessibilityLiveRegion="polite">
            <Icon name="check" size={18} color={Maple.success} />
            <Text style={styles.kept}>Saved</Text>
          </View>
        ) : null}
      </View>
    </PageCard>
  );
}

export function ResultsSide({ s, results, teacher }: { s: ActivityPageState; results: Results; teacher: ReactNode }) {
  const followUp = s.tabs.find((t) => t.key === 'followup');
  return (
    <>
      {teacher}
      <ReflectionCard s={s} results={results} />
      {results.upNext && followUp?.state === 'open' ? (
        <View style={[ui.card, styles.next]}>
          <View style={ui.titleRow}>
            <Icon name="target" size={22} color={Maple.blue} />
            <Text style={ui.title}>Up next</Text>
          </View>
          <View style={ui.stackTight}>
            <Text style={ui.label}>{results.upNext.title}</Text>
            <Text style={ui.quiet}>{results.upNext.meta}</Text>
          </View>
          <PageButton label="View follow-up" forward block onPress={() => s.setTab('followup')} />
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  score: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.xl },
  ringSide: { flexGrow: 1, flexBasis: 180, alignItems: 'center' },
  scoreRule: { width: 1, alignSelf: 'stretch', backgroundColor: Maple.border },
  scoreText: { flexGrow: 1.4, flexBasis: 220 },
  marks: { ...TypeScale.kpi, color: Maple.navy },
  scoreLine: { marginVertical: Space.xs, maxWidth: 360 },
  marked: { alignItems: 'flex-start', paddingTop: Space.xs },
  table: { borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control, overflow: 'hidden' },
  working: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, minHeight: 32 },
  underlined: { textDecorationLine: 'underline' },
  tr: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingVertical: Space.sm, paddingHorizontal: Space.sm },
  headRow: { backgroundColor: Maple.blueSoft },
  th: { ...TypeScale.label, fontWeight: '700', color: Maple.navy },
  name: { flex: 1.1, minWidth: 0 },
  trNarrow: { flexWrap: 'wrap', rowGap: Space.xxs },
  noteNarrow: { flexBasis: '100%' },
  reviewText: { flexGrow: 1, flexShrink: 1, flexBasis: 220, minWidth: 220 },
  mark: { width: 72, alignItems: 'flex-start' },
  // Wide enough for "Demonstrating competency" on one line.
  level: { width: 232, alignItems: 'flex-start' },
  levelStacked: { alignItems: 'flex-start' },
  note: { flex: 2, minWidth: 0 },
  review: { gap: Space.xs, padding: Space.md, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.blueLine, backgroundColor: Maple.blueSoft },
  reviewLine: { ...TypeScale.body, fontWeight: '700', color: Maple.navy },
  kept: { ...TypeScale.label, color: Maple.successText },
  next: { borderColor: Maple.blueLine, backgroundColor: Maple.blueSoft },
});
