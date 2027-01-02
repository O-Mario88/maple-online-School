/**
 * The class teacher's promotion review on Students (/teach/learners), as Edwin approved it on 1 January 2027: each
 * learner's year against the targets, what Maple suggests, and what the teacher recommends. Only the Headteacher decides.
 */
import { type ReactNode, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ErrorText, Loading, Tap } from '@/components/ui';
import { Maple, Space } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { LinkButton, PageButton, PageCard, TextBox } from '@/features/learner/activity/parts';
import { levelLabel } from '@/features/learner/subjects/subject-library';
import { Problem, SelectBox } from '@/features/teacher/marking/marking-parts';
import { useMe } from '@/lib/auth/auth-context';
import { dayMonthYear } from '@/lib/format/dates';
import { staffSchools } from '@/lib/roles';
import { toast } from '@/lib/toast';
import { useWindowDimensions } from '@/lib/window-size';

import { Panel, StatePill } from './parts';
import { averageWords, className, criticalWords, firstName, type Kind, ofWords, readinessTone, RECOMMEND_OPTIONS, recommendWords, type Review, type ReviewLearner, share, subjectsMet, whyTitle, whyWords, type Work, workBySubject, workLine, workWordsOf, yearLine } from './promotion';
import { type Recommendation, usePromotionOverview, usePromotionReview, useReviewActions, useSetStudy, useStudyFor } from './promotion-api';

const ROWS = 6;
/** Below this the eight columns no longer fit, so each learner is a block of their own. */
const TABLE_ROOM = 1180;
const REASON_MAX = 1000;
const COLUMNS = ['Learner', 'Average', 'Outcomes met', 'Compulsory subjects', 'Critical skills still to show', 'Readiness', 'Work done', 'You recommend'] as const;

type Typed = Readonly<Record<number, { readonly recommend: Kind; readonly reason: string }>>;

const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Not saved. Try again.');

/** What stands for a learner: what was typed here, else what was saved, else Maple's suggestion. */
function standing(x: ReviewLearner, typed: Typed): { recommend: Kind; reason: string } {
  return typed[x.id] ?? { recommend: (x.recommended || x.suggested) as Kind, reason: x.reason };
}

interface CardProps {
  readonly review: Review;
  readonly save: (learners: readonly Recommendation[]) => Promise<void>;
  readonly send: () => Promise<void>;
  /** What the learner opened should study. */
  readonly study: (learner: ReviewLearner) => ReactNode;
}

export function ReviewCard({ review, save, send, study }: CardProps) {
  const wide = useWindowDimensions().width >= TABLE_ROOM;
  const [typed, setTyped] = useState<Typed>({});
  const [picked, setPicked] = useState<number | null>(null);
  const [all, setAll] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const rows = all ? review.learners : review.learners.slice(0, ROWS);
  const open = review.learners.find((x) => x.id === picked) ?? review.learners.find((x) => x.suggested !== 'promote' && x.suggested !== 'promote_enrichment') ?? review.learners[0];
  const reviewed = review.learners.filter((x) => x.recommended || typed[x.id]).length;
  const untouched = review.learners.length - reviewed;
  const waiting = review.learners.filter((x) => x.suggested === 'insufficient');
  const change = (x: ReviewLearner, next: Partial<{ recommend: Kind; reason: string }>) => {
    setTyped((t) => ({ ...t, [x.id]: { ...standing(x, t), ...next } }));
    setPicked(x.id);
    setProblem(null);
  };
  const bodies = (everyone: boolean): Recommendation[] => review.learners.filter((x) => everyone || typed[x.id]).map((x) => ({ learner_id: x.id, ...standing(x, typed) }));
  const unexplained = (everyone: boolean) => review.learners.find((x) => (everyone || typed[x.id]) && standing(x, typed).recommend !== x.suggested && !standing(x, typed).reason.trim());
  const keep = async (sending: boolean) => {
    const missing = unexplained(sending);
    if (missing) {
      setPicked(missing.id);
      setProblem(`Say why you recommend something else for ${missing.name}.`);
      return;
    }
    try {
      const body = bodies(sending);
      if (body.length) await save(body);
      if (sending) await send();
      setTyped({});
      setProblem(null);
      toast(sending ? 'Sent to the Director of Studies.' : 'Saved. You can come back to it.');
    } catch (e) {
      setProblem(messageOf(e));
    }
  };
  const facts = [
    review.next ? `${levelLabel(review.level)} to ${levelLabel(review.next)}` : levelLabel(review.level),
    review.year,
    `${reviewed} of ${review.learners.length} learners reviewed`,
    review.marked.of > 0 ? `${ofWords(review.marked)} subject teachers have confirmed their marks` : '',
  ].filter(Boolean);
  const about = (x: ReviewLearner) => (
    <View style={wide ? st.panels : ui.stack}>
      <View style={wide && ui.grow}>
        <Panel title={whyTitle(x.name, standing(x, typed).recommend)}>
          <Text style={ui.text}>{whyWords(x, review.targets)}</Text>
        </Panel>
      </View>
      <View style={wide && ui.grow}>
        {study(x)}
      </View>
      <View style={wide && ui.grow}>
        <Panel title={`Your reason for ${firstName(x.name)} (sent with the recommendation)`}>
          {review.can_recommend ? (
            <TextBox label={`Your reason for ${x.name}`} hideLabel tall maxLength={REASON_MAX} value={standing(x, typed).reason} onChangeText={(reason) => change(x, { reason })} />
          ) : (
            <Text style={ui.text}>{x.reason || 'None was given.'}</Text>
          )}
        </Panel>
      </View>
    </View>
  );
  return (
    <PageCard wide>
      <View style={st.head}>
        <View style={st.headWords}>
          <Text style={ui.title} accessibilityRole="header">{`Promotion review, ${className(review.class)}`}</Text>
          <Text style={ui.quiet}>{facts.join(' · ')}</Text>
        </View>
        {review.can_recommend && review.learners.length > 0 ? (
          <View style={st.buttons}>
            <PageButton label="Save for later" look="quiet" disabled={Object.keys(typed).length === 0} onPress={() => keep(false)} />
            <PageButton label="Send to Director of Studies" onPress={() => keep(true)} />
          </View>
        ) : null}
      </View>
      <Where review={review} />
      <Problem says={problem} />
      {review.learners.length === 0 ? <Text style={ui.text}>No learner is in this class.</Text> : null}
      {wide && rows.length ? <TableHead /> : null}
      <View>
        {rows.map((x) => {
          const picker = review.can_recommend ? (
            <SelectBox label={`You recommend for ${x.name}`} value={standing(x, typed).recommend} options={RECOMMEND_OPTIONS} onChange={(recommend) => change(x, { recommend })} />
          ) : (
            <Text style={ui.strong}>{recommendWords(x.recommended)}</Text>
          );
          const row = { x, review, open: x.id === open?.id, onOpen: () => setPicked(x.id), picker };
          // On a phone why, the study and the reason follow the learner they are about; a table keeps them under it.
          return wide ? (
            <WideRow key={x.id} {...row} />
          ) : (
            <NarrowRow key={x.id} {...row}>
              {row.open ? about(x) : null}
            </NarrowRow>
          );
        })}
      </View>
      {!all && review.learners.length > ROWS ? <LinkButton label={`Show ${review.learners.length - ROWS} more learners`} icon="chevronDown" onPress={() => setAll(true)} /> : null}
      {wide && open ? about(open) : null}
      <Text style={ui.quiet}>
        {[
          'A missing mark is never counted as zero.',
          waiting.length ? `${waiting.length === 1 ? `${waiting[0].name} stays` : `${waiting.length} learners stay`} “Waiting for marks” until every compulsory subject is marked.` : '',
          review.can_recommend && untouched > 0 && reviewed > 0 ? `Maple’s suggestion is sent for the ${untouched} you haven’t changed.` : '',
          review.can_recommend && reviewed === 0 ? 'Each box starts with what Maple suggests. You decide what to recommend.' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      </Text>
    </PageCard>
  );
}

/** Where the review is once it has left the class teacher, or why it came back. */
function Where({ review }: { review: Review }) {
  if (review.status === 'returned') {
    return (
      <View style={st.back}>
        <Text style={st.backText}>{`The Director of Studies sent this back: ${review.returned_note}`}</Text>
      </View>
    );
  }
  const on = (at: string | null) => (at ? ` on ${dayMonthYear(at)}` : '');
  const says = { draft: '', sent: `Sent to the Director of Studies${on(review.sent_at)}.`, agreed: `The Director of Studies agreed${on(review.agreed_at)}. The Headteacher decides next.`, approved: 'The Headteacher has decided.' }[review.status];
  return says ? <Text style={ui.text}>{says}</Text> : null;
}

function TableHead() {
  return (
    <View style={[st.row, st.th]}>
      {COLUMNS.map((c, i) => (
        <Text key={c} style={[ui.label, COLS[i]]}>
          {c}
        </Text>
      ))}
    </View>
  );
}

interface RowProps {
  readonly x: ReviewLearner;
  readonly review: Review;
  readonly open: boolean;
  readonly onOpen: () => void;
  readonly picker: ReactNode;
}

function Name({ x, open, onOpen }: Pick<RowProps, 'x' | 'open' | 'onOpen'>) {
  return (
    <Tap onPress={onOpen} label={`${x.name}: why, and what to study`} selected={open} style={st.name}>
      <Text style={[ui.strong, open && st.nameOn]}>{x.name}</Text>
    </Tap>
  );
}

function WideRow({ x, review, open, onOpen, picker }: RowProps) {
  const cells = [averageWords(x.average), share(x.outcomes), ofWords(subjectsMet(x, review.targets)), criticalWords(x)];
  return (
    <View style={[st.row, st.line]}>
      <View style={COLS[0]}>
        <Name x={x} open={open} onOpen={onOpen} />
      </View>
      {cells.map((c, i) => (
        <Text key={COLUMNS[i + 1]} style={[st.value, COLS[i + 1]]}>
          {c}
        </Text>
      ))}
      <View style={COLS[5]}>
        <StatePill label={x.band} tone={readinessTone(x.average)} />
      </View>
      <Text style={[st.value, COLS[6]]}>{workWordsOf(x)}</Text>
      <View style={COLS[7]}>{picker}</View>
    </View>
  );
}

function NarrowRow({ x, review, open, onOpen, picker, children }: RowProps & { children: ReactNode }) {
  return (
    <View style={[st.block, st.line]}>
      <View style={ui.between}>
        <Name x={x} open={open} onOpen={onOpen} />
        <View>
          <StatePill label={x.band} tone={readinessTone(x.average)} />
        </View>
      </View>
      <Text style={ui.text}>{yearLine(x, review.targets)}</Text>
      {picker}
      {children}
    </View>
  );
}

interface StudyProps {
  readonly x: ReviewLearner;
  /** Null while it is read. */
  readonly work: readonly Work[] | null;
  readonly problem?: string | null;
  readonly set: (work: readonly Work[]) => Promise<void>;
}

export function StudyPanel({ x, work, problem: unread = null, set }: StudyProps) {
  const [problem, setProblem] = useState<string | null>(null);
  const toSet = (work ?? []).filter((w) => w.ref && !w.set);
  const press = async () => {
    try {
      await set(toSet);
      setProblem(null);
      toast(`Set for ${firstName(x.name)}.`);
    } catch (e) {
      setProblem(messageOf(e));
    }
  };
  return (
    <Panel title={`${x.name}: what to study`}>
      {work === null && !unread ? <Text style={ui.quiet}>Reading the year’s work…</Text> : null}
      {work?.length === 0 ? <Text style={ui.text}>Nothing in the marked work asks for more study yet.</Text> : null}
      {workBySubject(work ?? [], x.compulsory).map((s) => (
        <View key={s.subject} style={st.study}>
          <Text style={[ui.strong, st.subject]}>{s.subject}</Text>
          <Text style={[ui.text, ui.grow]}>{s.work.map((w) => `${workLine(w)}${w.set ? ' (set)' : ''}`).join('\n')}</Text>
        </View>
      ))}
      {toSet.length ? <LinkButton label={`Set ${toSet.length === 1 ? 'this' : 'these'} for ${firstName(x.name)}`} icon="plus" onPress={() => void press()} /> : null}
      <Problem says={problem ?? unread} />
    </Panel>
  );
}

function LiveStudy({ school, classId, x }: { school: number; classId: number; x: ReviewLearner }) {
  const study = useStudyFor(school, classId, x.id);
  const set = useSetStudy(school, classId);
  return <StudyPanel x={x} work={study.data ?? null} problem={study.error?.message ?? null} set={(work) => set(x.id, work)} />;
}

/** The review of one class, from the server. */
export function LiveReviewCard({ school, classId }: { school: number; classId: number }) {
  const review = usePromotionReview(school, classId);
  const actions = useReviewActions(school, classId);
  if (review.isPending) return <Loading label="Loading the promotion review" />;
  if (!review.data) {
    return (
      <PageCard title="Promotion review">
        <ErrorText message={review.error?.message ?? ''} />
        <View style={st.again}>
          <PageButton look="quiet" label="Try again" onPress={() => void review.refetch()} />
        </View>
      </PageCard>
    );
  }
  return <ReviewCard review={review.data} save={actions.save} send={() => actions.step('send')} study={(x) => <LiveStudy key={x.id} school={school} classId={classId} x={x} />} />;
}

/**
 * The reviews of the classes a teacher is class teacher of, in the year's last term. One still with them is at the top of
 * the page, and one they have sent on is at its foot.
 */
export function MyReviews({ at }: { at: 'top' | 'foot' }) {
  const me = useMe();
  const schools = staffSchools(me.data?.memberships ?? []);
  return schools.map((s) => <SchoolReviews key={s.id} school={s.id} teacher={me.data?.id ?? 0} at={at} />);
}

function SchoolReviews({ school, teacher, at }: { school: number; teacher: number; at: 'top' | 'foot' }) {
  const overview = usePromotionOverview(school);
  const mine = (overview.data?.reviews ?? []).filter((r) => r.teacher_id === teacher && (r.status === 'draft' || r.status === 'returned') === (at === 'top'));
  return mine.map((r) => <LiveReviewCard key={r.class_id} school={school} classId={r.class_id} />);
}

const col = (flex: number) => ({ flex, minWidth: 0 });
const COLS = [col(1.5), col(0.8), col(0.9), col(1.15), col(1.1), col(1.3), col(1), col(2.1)] as const;

const st = StyleSheet.create({
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Space.sm },
  headWords: { flexGrow: 1, flexShrink: 1, flexBasis: 280, minWidth: 220, gap: Space.xxs },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', flexShrink: 1, maxWidth: '100%', gap: Space.sm },
  back: { padding: Space.sm, borderRadius: 10, backgroundColor: Maple.warningSoft },
  backText: { ...ui.text, color: Maple.warningText },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingHorizontal: Space.sm, paddingVertical: Space.sm },
  th: { backgroundColor: Maple.blueSelected },
  line: { borderBottomWidth: 1, borderBottomColor: Maple.border },
  block: { gap: Space.xs, paddingVertical: Space.sm },
  name: { minHeight: 44, justifyContent: 'center', flexShrink: 1 },
  nameOn: { color: Maple.blueText, textDecorationLine: 'underline' },
  value: { ...ui.text, color: Maple.navy },
  panels: { flexDirection: 'row', gap: Space.md },
  study: { flexDirection: 'row', gap: Space.sm, paddingVertical: Space.xxs },
  subject: { width: 128 },
  again: { alignSelf: 'flex-start' },
});
