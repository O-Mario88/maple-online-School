/**
 * The assessment beside the work. Released work shows its score, each criterion's marks and Correct assessment.
 * Work still to mark shows a box for each criterion, with a suggestion beside it where one is ready: the teacher
 * accepts it, changes it or sets it aside, and nothing is recorded until they mark the work as assessed.
 */
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Maple, Space, TypeScale } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { Done, PageButton, PageCard, Ring, TextBox } from '@/features/learner/activity/parts';
import { useWindowDimensions } from '@/lib/window-size';

import { type AssessmentView, canAssess, type LearnerWork, type Level, percentOf, totalOf } from './marking-page';
import { DataTable, DRAWER_WIDTH, Inner, LevelChoice, MarkBox, MarkPill, marksTyped, Pill } from './marking-parts';
import type { MarkingPageState } from './useMarkingPage';

const RING = 104;
const RING_LINE = 10;
const FEEDBACK_LIMIT = 1200;
/** The marks table's columns beside a suggestion. On a phone each is as wide as its longest word, so none is split. */
const COLUMNS = [5, 3, 4, 4];
const PHONE_COLUMNS = [108, 36, 76, 72];

function Released({ a, s }: { a: AssessmentView; s: MarkingPageState }) {
  const max = a.criteria.reduce((sum, c) => sum + c.max, 0);
  const total = totalOf(a.criteria.map((c) => c.marks));
  const percent = percentOf(total, max) ?? 0;
  return (
    <>
      <Inner>
        <View style={styles.score}>
          <Text style={styles.total}>{`${total ?? '–'}/${max}`}</Text>
          <View style={styles.rule} />
          <Ring percent={percent} size={RING} line={RING_LINE} color={Maple.success} says={`${percent} percent`} big />
          <View style={styles.released}>
            <Pill label="Released" tone="good" />
          </View>
        </View>
        {a.aiReviewed ? (
          <View style={ui.row}>
            <Done size={20} />
            <Text style={[ui.text, styles.ink]}>AI suggestion reviewed by teacher</Text>
          </View>
        ) : null}
        {a.version > 1 ? <Text style={ui.quiet}>{`Version ${a.version}. Every earlier version is kept in History.`}</Text> : null}
        <Inner flush>
          {a.criteria.map((c, i) => (
            <View key={c.name} style={[styles.criterion, i > 0 && ui.line]}>
              <Text style={[ui.strong, ui.grow]}>{c.name}</Text>
              <MarkPill marks={c.marks} max={c.max} />
            </View>
          ))}
        </Inner>
        <PageButton block icon="squarePen" label="Correct assessment" onPress={() => s.setDrawer({ kind: 'correct' })} />
      </Inner>
      {a.feedback ? (
        <View style={ui.stackTight}>
          <Text style={ui.strong}>Feedback released to the learner</Text>
          <Text style={[ui.text, styles.ink]}>{a.feedback}</Text>
        </View>
      ) : null}
    </>
  );
}

function Seen({ title, items }: { title: string; items: readonly string[] }) {
  return (
    <View style={ui.stackTight}>
      <Text style={ui.strong}>{title}</Text>
      {items.map((item) => (
        <Text key={item} style={[ui.text, styles.ink]}>{`•  ${item}`}</Text>
      ))}
    </View>
  );
}

function Marking({ work, s }: { work: LearnerWork; s: MarkingPageState }) {
  const { width } = useWindowDimensions();
  const a = work.assessment;
  const criteria = a?.criteria ?? s.view.guide.map((g) => ({ name: g.name, max: g.marks, marks: null, suggested: null, level: null, outcome: g.outcome }));
  const { draft } = s;
  const suggested = !draft.rejected && criteria.some((c) => c.suggested !== null);
  const max = criteria.reduce((sum, c) => sum + c.max, 0);
  const suggestion = totalOf(criteria.map((c) => c.suggested));
  const typed = criteria.map((c, i) => marksTyped(draft.marks[i] ?? '', c.max));
  const total = totalOf(typed);
  const setMark = (i: number, text: string) => s.setDraft({ ...draft, marks: criteria.map((_, at) => (at === i ? text : (draft.marks[at] ?? ''))) });
  const accept = () => s.setDraft({ ...draft, accepted: true, marks: criteria.map((c) => (c.suggested === null ? '' : String(c.suggested))) });
  // Setting the suggestion aside takes back the marks it put in, and leaves those the teacher changed.
  const reject = () =>
    s.setDraft({ ...draft, rejected: true, accepted: false, marks: criteria.map((c, i) => (draft.accepted && draft.marks[i] === String(c.suggested) ? '' : (draft.marks[i] ?? ''))) });
  const levels = criteria.map((_, i) => draft.levels[i] ?? null);
  const setLevel = (i: number, level: Level) => s.setDraft({ ...draft, levels: levels.map((l, at) => (at === i ? level : l)) });
  const ready = canAssess({ marks: typed, levels });
  const returnable = draft.feedback.trim() !== '' && levels.every((l) => l !== null);
  const send = (outcome: 'assessed' | 'returned') => s.actions.assess({ marks: typed.map((m) => m ?? 0), levels: levels.map((l) => l ?? 'further_practice'), feedback: draft.feedback.trim(), outcome, rejected: draft.rejected });
  const draftFeedback = s.actions.draftFeedback;
  const phone = width <= DRAWER_WIDTH;
  const columns = suggested ? ['Criterion', phone ? 'Max' : 'Maximum', 'AI suggestion', 'Teacher mark'] : ['Criterion', 'Maximum', 'Teacher mark'];
  const rows = criteria.map((c, i) => {
    const box = <MarkBox key="box" label={`Marks for ${c.name}`} value={draft.marks[i] ?? ''} max={c.max} onChange={(text) => setMark(i, text)} />;
    return suggested ? [c.name, String(c.max), c.suggested === null ? '–' : String(c.suggested), box] : [c.name, String(c.max), box];
  });
  const totals = suggested ? ['Total', String(max), suggestion === null ? '–' : String(suggestion), total === null ? '–' : String(total)] : ['Total', String(max), total === null ? '–' : String(total)];
  return (
    <>
      {suggested && suggestion !== null ? (
        <Inner>
          <View style={ui.row}>
            <Icon name="sparkle" size={20} color={Maple.blue} />
            <Text style={[ui.strong, ui.grow]}>{`AI suggested score: ${suggestion}/${max} — ${percentOf(suggestion, max)}%`}</Text>
          </View>
          <Pill label="Awaiting teacher verification" tone="warning" />
          <View style={ui.wrap}>
            <PageButton look="quiet" label="Accept suggested marks" onPress={accept} />
            <PageButton look="quiet" label="Reject suggestion" onPress={reject} />
          </View>
        </Inner>
      ) : null}
      <DataTable says="Marks for each criterion" columns={columns} rows={rows} total={totals} flex={suggested ? (phone ? PHONE_COLUMNS : COLUMNS) : [3, 2, 3]} tight="closest" />
      <View style={ui.stackTight}>
        <Text style={ui.title}>Competency assessment</Text>
        <Text style={ui.quiet}>Give the level the work shows on each criterion. The level is yours to judge and is not worked out from the marks.</Text>
        <Inner flush>
          {criteria.map((c, i) => (
            <View key={c.name} style={i > 0 && ui.line}>
              <LevelChoice name={c.name} outcome={c.outcome} value={levels[i]} onChange={(level) => setLevel(i, level)} />
            </View>
          ))}
        </Inner>
      </View>
      {suggested && a?.observations ? (
        <Inner>
          <Text style={ui.title}>AI observations</Text>
          <Seen title="Strengths" items={a.observations.strengths} />
          <Seen title="Identified difficulties" items={a.observations.difficulties} />
          <Seen title="Suggested intervention" items={a.observations.interventions} />
          {a.observations.checks?.length ? <Seen title="Check these yourself" items={a.observations.checks} /> : null}
          <Text style={ui.quiet}>Suggestions are for you to check against the work. Nothing is recorded until you mark it.</Text>
        </Inner>
      ) : null}
      <TextBox label="Feedback to the learner" tall value={draft.feedback} onChangeText={(feedback) => s.setDraft({ ...draft, feedback })} maxLength={FEEDBACK_LIMIT} placeholder="What went well, and what to work on next." />
      {draftFeedback ? <PageButton look="quiet" icon="sparkle" label="Generate feedback draft" onPress={async () => s.setDraft({ ...draft, feedback: await draftFeedback() })} /> : null}
      <PageButton block label="Mark as assessed" disabled={!ready} onPress={() => send('assessed')} />
      {total !== null && !ready ? <Text style={ui.quiet}>Choose a level for every criterion to mark the work.</Text> : null}
      <PageButton block look="quiet" label="Return for improvement" disabled={!returnable} onPress={() => send('returned')} />
      {returnable ? null : <Text style={ui.quiet}>To return the work, say what the learner should improve and give a level on each criterion. Returned work carries no marks.</Text>}
    </>
  );
}

export function AssessmentCard({ s, work }: { s: MarkingPageState; work: LearnerWork }) {
  const a = work.assessment;
  return (
    <PageCard title="Assessment" icon="award">
      {!work.submission ? <Text style={ui.text}>There is no work to assess yet.</Text> : a?.released ? <Released a={a} s={s} /> : work.row.status === 'returned' ? <Text style={ui.text}>This work was returned for improvement. It comes back here when the learner hands it in again.</Text> : <Marking work={work} s={s} />}
    </PageCard>
  );
}

const styles = StyleSheet.create({
  score: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.md },
  total: { ...TypeScale.displayTitle, color: Maple.navy },
  rule: { width: 1, height: 56, backgroundColor: Maple.borderStrong },
  released: { marginLeft: 'auto' },
  criterion: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingHorizontal: Space.sm, paddingVertical: Space.xs },
  ink: { color: Maple.navy },
});
