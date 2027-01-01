/**
 * The Submission tab: what the learner wrote at each step, and their working with the teacher's marks on it. The
 * learner's own words are never changed: a highlight, a tick or cross and a comment sit on top of them.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { ControlHeight, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { LinkButton, PageButton, TextBox } from '@/features/learner/activity/parts';
import type { IconName } from '@/lib/icons';

import { type LineTool, planText, type SubmissionView, type WorkingLine } from './marking-page';
import { DataTable, Inner } from './marking-parts';
import type { MarkingPageState } from './useMarkingPage';

const TOOLS: readonly { readonly key: LineTool; readonly icon: IconName; readonly label: string; readonly does: string }[] = [
  { key: 'highlight', icon: 'highlighter', label: 'Highlight', does: 'highlight it' },
  { key: 'pen', icon: 'edit', label: 'Tick or cross', does: 'tick it, cross it or clear the mark' },
  { key: 'comment', icon: 'chatBubble', label: 'Comment', does: 'comment on it' },
];

const COMMENT_LIMIT = 300;

/** A label on the left and what the learner wrote beside it; they stack on a narrow card. */
function Answer({ label, children, stacked }: { label: string; children: string; stacked: boolean }) {
  return (
    <View style={[styles.answer, stacked && styles.answerStacked]}>
      <Text style={[ui.strong, !stacked && styles.answerLabel]}>{label}</Text>
      <Text style={[ui.text, styles.answerText]}>{children || 'Nothing written.'}</Text>
    </View>
  );
}

function Tools({ s }: { s: MarkingPageState }) {
  return (
    <View style={ui.row} accessibilityRole="radiogroup" accessibilityLabel="Marking tool">
      {TOOLS.map((t) => {
        const on = s.tool === t.key;
        return (
          <Tap key={t.key} role="radio" checked={on} label={t.label} onPress={() => s.setTool(t.key)} style={[styles.tool, on && styles.toolOn]} hoverStyle={on ? undefined : styles.toolHover}>
            <Icon name={t.icon} size={20} color={Maple.navy} />
          </Tap>
        );
      })}
    </View>
  );
}

function Line({ line, s }: { line: WorkingLine; s: MarkingPageState }) {
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState('');
  const tool = TOOLS.find((t) => t.key === s.tool) ?? TOOLS[0];
  const press = () => {
    // A refused mark is said on the page; nothing else is left to do with it here.
    if (s.tool === 'highlight') return void Promise.resolve(s.actions.highlight(line.id)).catch(() => undefined);
    if (s.tool === 'pen') return void Promise.resolve(s.actions.mark(line.id)).catch(() => undefined);
    setWriting(true);
  };
  const send = async () => {
    await s.actions.comment(line.id, text.trim());
    setText('');
    setWriting(false);
  };
  return (
    <View style={ui.stack}>
      {line.heading ? <Text style={ui.strong}>{line.heading}</Text> : null}
      <Tap onPress={press} label={`${line.text.replace(/\.$/, '')}. Press to ${tool.does}`} style={[styles.line, line.highlighted && styles.lineOn]} hoverStyle={styles.lineHover}>
        {line.mark ? (
          <View style={[styles.sign, line.mark === 'tick' ? styles.signTick : styles.signCross]} accessible accessibilityLabel={line.mark === 'tick' ? 'Marked correct' : 'Marked as an error'}>
            <Icon name={line.mark === 'tick' ? 'tick' : 'close'} size={14} color={Maple.white} strokeWidth={3} />
          </View>
        ) : null}
        <Text style={[styles.lineText, ui.grow]}>{line.text}</Text>
        {line.comments.length > 0 ? (
          <View style={ui.row} accessible accessibilityLabel={`${line.comments.length} ${line.comments.length === 1 ? 'comment' : 'comments'}`}>
            <Icon name="chatBubble" size={18} color={Maple.blueText} />
            <Text style={styles.commentCount}>{line.comments.length}</Text>
          </View>
        ) : null}
      </Tap>
      {line.comments.map((c, i) => (
        <View key={i} style={styles.comment}>
          <Icon name="chatBubble" size={20} color={Maple.blueText} />
          <Text style={[ui.text, styles.commentText]}>{c}</Text>
        </View>
      ))}
      {writing ? (
        <View style={ui.stack}>
          <TextBox label={`Comment on ${line.label}`} hideLabel tall value={text} onChangeText={setText} maxLength={COMMENT_LIMIT} placeholder="What should the learner notice here?" autoFocus />
          <View style={[ui.row, styles.end]}>
            <PageButton look="quiet" label="Cancel" onPress={() => setWriting(false)} />
            <PageButton label="Add comment" disabled={text.trim() === ''} onPress={send} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

export function SubmissionTab({ s, work, stacked }: { s: MarkingPageState; work: SubmissionView; stacked: boolean }) {
  const table = work.working.table;
  return (
    <Inner>
      <Answer label="Understanding" stacked={stacked}>
        {work.understanding.answer}
      </Answer>
      <View style={ui.line} />
      <Answer label="Plan" stacked={stacked}>
        {planText(work.plan)}
      </Answer>
      <View style={ui.line} />
      <View style={ui.between}>
        <Text style={ui.strong}>Working</Text>
        <Tools s={s} />
      </View>
      {table ? <DataTable says="The learner’s working" columns={table.columns} rows={table.rows} flex={[2, 2, 2]} /> : null}
      {work.working.lines.map((line) => (
        <Line key={line.id} line={line} s={s} />
      ))}
      {work.evidence.length > 0 ? <LinkButton lead icon="paperclip" label="View notebook page" onPress={() => s.setTab('evidence')} /> : null}
      <View style={ui.line} />
      {work.plan.conclusion ? (
        <>
          <Answer label="Recommendation" stacked={stacked}>
            {work.plan.conclusion}
          </Answer>
          <View style={ui.line} />
        </>
      ) : null}
      <Answer label="Reflection" stacked={stacked}>
        {[work.reflection.answer, work.reflection.assumptions].filter(Boolean).join(' ')}
      </Answer>
    </Inner>
  );
}

const styles = StyleSheet.create({
  answer: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md },
  answerStacked: { flexDirection: 'column', gap: Space.xxs },
  answerLabel: { width: 132 },
  answerText: { flex: 1, color: Maple.navy },
  tool: { width: ControlHeight.standard, height: ControlHeight.standard, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.surface },
  toolOn: { borderColor: Maple.gold, backgroundColor: Maple.goldSoft },
  toolHover: { backgroundColor: Maple.blueSoft },
  line: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: ControlHeight.touch, paddingHorizontal: Space.sm, paddingVertical: Space.xs, borderRadius: Radii.control, backgroundColor: Maple.subtle },
  lineOn: { backgroundColor: Maple.goldSoft },
  lineHover: { backgroundColor: Maple.goldTint },
  lineText: { ...TypeScale.body, fontWeight: '700', color: Maple.navy },
  sign: { width: 22, height: 22, borderRadius: Radii.pill, alignItems: 'center', justifyContent: 'center' },
  signTick: { backgroundColor: Maple.success },
  signCross: { backgroundColor: Maple.error },
  commentCount: { ...TypeScale.label, fontWeight: '700', color: Maple.blueText },
  comment: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm, paddingHorizontal: Space.sm, paddingVertical: Space.sm, borderRadius: Radii.control, backgroundColor: Maple.blueSelected },
  commentText: { flex: 1, color: Maple.navy },
  end: { justifyContent: 'flex-end' },
});
