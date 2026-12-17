/**
 * Q&A with Learners: a teacher's review of the answers to their School Network question, drawn exactly as
 * the Dec 2026 desktop and mobile mockups show it. Both builds draw this page; the sample build from
 * mock.learner.questionReview, real builds from the API (GET /network/posts/{id}/review/) with every
 * control sending its change through QaOps.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { Sheet, SheetButton } from '@/components/ui/Sheet';
import type { NavSection } from '@/lib/network/feed';
import { qaNav, qaTabs } from '@/lib/network/qa-frame';
import type { AnswerReview, AnswerTab, QuestionReview } from '@/lib/network/review';
import { toast } from '@/lib/toast';

import { AnswerCard, AnswersHeader, type ComposerTools, type QaSize } from './QaAnswers';
import { Banner, InsightsCard, ProgressCard, ProgressStrip } from './QaCards';
import { QaDeskFrame, type QaPerson } from './QaDeskFrame';
import { QaPhoneFrame } from './QaPhoneFrame';
import { Qa } from './qa-style';
import { type QaOps, type QuestionChange, useQaReview } from './use-qa-review';

export interface QuestionReviewProps {
  review: QuestionReview;
  person: QaPerson;
  /** The teacher's School Network menu, with its links and counts. */
  nav: readonly NavSection[];
  trialDays: number | null;
  ops?: QaOps;
  /** Voice notes and attachments on feedback. */
  tools?: ComposerTools;
}

const ACTIVE = 'qa';
const SOON: ComposerTools = {
  voice: () => toast('Voice notes on feedback are on their way.'),
  attach: () => toast('Attachments on feedback are on their way.'),
};

function useQuestion(review: QuestionReview, ops?: QaOps) {
  const [q, setQ] = useState(review);
  // A refetch brings the API's question.
  const [fetched, setFetched] = useState(review);
  if (fetched !== review) {
    setFetched(review);
    setQ(review);
  }
  const change = async (c: QuestionChange) => {
    const ok = ops ? await ops.edit(c) : true;
    if (!ok) return false;
    setQ((x) => ({ ...x, title: c.title ?? x.title, prompt: c.prompt ?? x.prompt, keyConcepts: c.concepts ?? x.keyConcepts, open: c.open ?? x.open }));
    return true;
  };
  return { q, change };
}

interface EditProps {
  q: QuestionReview;
  onClose: () => void;
  onSave: (c: QuestionChange) => Promise<boolean>;
}

/** The form starts from the question as it stands each time the sheet opens. */
function EditForm({ q, onClose, onSave }: EditProps) {
  const [title, setTitle] = useState(q.title);
  const [prompt, setPrompt] = useState(q.prompt);
  const [concepts, setConcepts] = useState(q.keyConcepts.join(', '));
  const save = async () => {
    const list = concepts
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean);
    if (await onSave({ title: title.trim(), prompt: prompt.trim(), concepts: list })) onClose();
  };
  return (
    <>
      <Text style={s.label}>Question</Text>
      <TextInput value={title} onChangeText={setTitle} style={s.field} accessibilityLabel="Question" />
      <Text style={s.label}>What learners should do</Text>
      <TextInput value={prompt} onChangeText={setPrompt} style={[s.field, s.fieldTall]} multiline accessibilityLabel="What learners should do" />
      <Text style={s.label}>Key concepts (up to six, separated by commas)</Text>
      <TextInput value={concepts} onChangeText={setConcepts} style={s.field} accessibilityLabel="Key concepts" />
      <SheetButton label="Save changes" primary disabled={!title.trim()} onPress={save} />
    </>
  );
}

function EditSheet({ visible, ...props }: EditProps & { visible: boolean }) {
  return (
    <Sheet visible={visible} title="Edit the question" onClose={props.onClose}>
      {visible ? <EditForm {...props} /> : null}
    </Sheet>
  );
}

function usePage({ review, ops }: QuestionReviewProps, firstTab: AnswerTab) {
  const { q, change } = useQuestion(review, ops);
  const qa = useQaReview(q, ops, firstTab);
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [answerMenu, setAnswerMenu] = useState<AnswerReview | null>(null);
  const [breakdown, setBreakdown] = useState(false);
  const sheets = (
    <>
      <EditSheet q={q} visible={editing} onClose={() => setEditing(false)} onSave={change} />
      <Sheet visible={menu} title="This question" onClose={() => setMenu(false)}>
        <SheetButton label="Edit the question" onPress={() => (setMenu(false), setEditing(true))} />
        <SheetButton label={q.open ? 'Close the question' : 'Reopen the question'} onPress={() => (setMenu(false), void change({ open: !q.open }))} />
        {q.progress.notAnswered ? <SheetButton label={`Remind ${q.progress.notAnswered} learners`} onPress={() => (setMenu(false), void qa.remind())} /> : null}
      </Sheet>
      <Sheet visible={answerMenu != null} title={answerMenu ? `${answerMenu.name}'s answer` : ''} onClose={() => setAnswerMenu(null)}>
        {answerMenu ? (
          <>
            <SheetButton label={answerMenu.helpful ? 'Remove the Helpful mark' : 'Mark helpful'} onPress={() => (setAnswerMenu(null), void qa.toggleHelpful(answerMenu.id))} />
            {answerMenu.feedback ? <SheetButton label="Edit your feedback" onPress={() => (setAnswerMenu(null), qa.startEdit(answerMenu.id))} /> : null}
          </>
        ) : null}
      </Sheet>
    </>
  );
  return { q, qa, sheets, openMenu: () => setMenu(true), edit: () => setEditing(true), onAnswerMenu: setAnswerMenu, breakdown, toggleBreakdown: () => setBreakdown((x) => !x) };
}

function Answers({ page, size, tools }: { page: ReturnType<typeof usePage>; size: QaSize; tools: ComposerTools }) {
  const { qa, q } = page;
  if (!qa.shown.length) return <Text style={s.empty}>{qa.query ? 'No answers match your search.' : 'No answers here yet.'}</Text>;
  return (
    <>
      {qa.shown.map((a) => (
        <AnswerCard key={a.id} a={a} qa={qa} size={size} concepts={q.keyConcepts} tools={tools} onMenu={page.onAnswerMenu} />
      ))}
    </>
  );
}

export function QuestionReviewDesk(props: QuestionReviewProps) {
  const page = usePage(props, 'all');
  const { q, qa } = page;
  return (
    <QaDeskFrame person={props.person} sections={qaNav(props.nav)} active={ACTIVE} trialDays={props.trialDays}>
      <View style={s.crumbs}>
        <Tap onPress={() => router.push('/network/teaching')} label="Back to Q&A with Learners" style={s.crumbBack}>
          <Icon name="arrowLeft" size={20} color={Qa.ink} />
        </Tap>
        <Tap onPress={() => router.push('/network/teaching')} label="Q&A with Learners">
          <Text style={s.crumbLink}>Q&A with Learners</Text>
        </Tap>
        <Text style={s.crumbSep}>/</Text>
        <Text style={s.crumbHere}>Question details</Text>
      </View>
      <Banner q={q} phone={false} onEdit={page.edit} onMenu={page.openMenu} />
      <View style={s.columns}>
        <View style={s.main}>
          <AnswersHeader qa={qa} size="desk" />
          <Answers page={page} size="desk" tools={props.tools ?? SOON} />
        </View>
        <View style={s.aside}>
          <ProgressCard p={q.progress} onRemind={() => void qa.remind()} />
          <InsightsCard q={q} open={page.breakdown} onBreakdown={page.toggleBreakdown} />
        </View>
      </View>
      {page.sheets}
    </QaDeskFrame>
  );
}

export function QuestionReviewPhone(props: QuestionReviewProps) {
  const page = usePage(props, 'needs');
  const [insights, setInsights] = useState(false);
  const { q, qa } = page;
  return (
    <QaPhoneFrame person={props.person} title="Q&A with Learners" tabs={qaTabs(props.nav)} sections={qaNav(props.nav)} active={ACTIVE}>
      <Banner q={q} phone onEdit={page.edit} onMenu={page.openMenu} />
      <ProgressStrip p={q.progress} onInsights={() => setInsights(true)} />
      <AnswersHeader qa={qa} size="phone" />
      <Answers page={page} size="phone" tools={props.tools ?? SOON} />
      <Sheet visible={insights} title="Answer insights" onClose={() => setInsights(false)}>
        <InsightsCard q={q} open={page.breakdown} onBreakdown={page.toggleBreakdown} framed={false} />
        {q.progress.notAnswered ? <SheetButton label={`Remind ${q.progress.notAnswered} learners`} onPress={() => void qa.remind()} /> : null}
      </Sheet>
      {page.sheets}
    </QaPhoneFrame>
  );
}

const s = StyleSheet.create({
  crumbs: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 48 },
  crumbBack: { width: 26, height: 30, alignItems: 'center', justifyContent: 'center', marginLeft: -2 },
  crumbLink: { color: Qa.blueText, fontSize: 13.5, fontWeight: '600' },
  crumbSep: { color: Qa.muted, fontSize: 13.5 },
  crumbHere: { color: Qa.ink, fontSize: 13.5, fontWeight: '500' },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 22 },
  main: { flex: 1 },
  aside: { width: 346, marginTop: 18 },
  empty: { marginTop: 24, color: Qa.muted, fontSize: 14, textAlign: 'center' },
  label: { marginTop: 10, marginBottom: 6, color: Qa.body, fontSize: 13, fontWeight: '600' },
  field: { minHeight: 40, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: Qa.line, color: Qa.ink, fontSize: 15 },
  fieldTall: { minHeight: 72, textAlignVertical: 'top' },
});
