/**
 * Q&A with Learners' answer list (the Dec 2026 mockups): the "Learner answers" heading with search and
 * order, the tabs, and each answer card: the learner's initials, Helpful, their answer, and either the
 * teacher's private feedback or the box to write it (quick replies, a voice note, an attachment).
 */
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { type AnswerReview, type AnswerSort, type AnswerTab, avatarTone, initials, quickReplies } from '@/lib/network/review';

import { FeedbackFiles, RecordingNow } from './QaFiles';
import { AVATAR_TONES, Qa } from './qa-style';
import type { QaState } from './use-qa-review';

export type QaSize = 'desk' | 'phone';

const TABS: Readonly<Record<QaSize, readonly { key: AnswerTab; label: string }[]>> = {
  desk: [
    { key: 'all', label: 'All answers' },
    { key: 'needs', label: 'Needs feedback' },
    { key: 'reviewed', label: 'Reviewed' },
    { key: 'helpful', label: 'Helpful' },
  ],
  phone: [
    { key: 'all', label: 'All' },
    { key: 'needs', label: 'Needs feedback' },
    { key: 'reviewed', label: 'Reviewed' },
  ],
};

const SORTS: readonly { key: AnswerSort; label: string }[] = [
  { key: 'newest', label: 'Newest first' },
  { key: 'oldest', label: 'Oldest first' },
];

function Avatar({ name, size }: { name: string; size: number }) {
  const tone = AVATAR_TONES[avatarTone(name)];
  return (
    <View style={[s.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: tone.bg }]}>
      <Text style={[s.avatarText, { color: tone.fg, fontSize: size * 0.42 }]}>{initials(name)}</Text>
    </View>
  );
}

function Count({ n, on }: { n: number; on?: boolean }) {
  return (
    <View style={[s.count, on && s.countOn]}>
      <Text style={[s.countText, on && s.countTextOn]}>{n}</Text>
    </View>
  );
}

export function AnswersHeader({ qa, size, onFilter }: { qa: QaState; size: QaSize; onFilter?: () => void }) {
  const [sorting, setSorting] = useState(false);
  const phone = size === 'phone';
  return (
    <View style={s.headWrap}>
      <View style={s.head}>
        <Text style={[s.headTitle, phone && s.headTitlePhone]}>Learner answers</Text>
        <Count n={qa.counts.all} />
        <View style={s.flex} />
        <Tap onPress={qa.toggleSearch} label="Search the answers" selected={qa.searching} style={[s.square, phone && s.squarePhone]}>
          <Icon name="search" size={phone ? 20 : 17} color={Qa.ink} />
        </Tap>
        {phone ? (
          <Tap onPress={onFilter ?? (() => setSorting(true))} label="Order the answers" style={[s.square, s.squarePhone]}>
            <Icon name="sliders" size={20} color={Qa.ink} />
          </Tap>
        ) : (
          <Tap onPress={() => setSorting(true)} label={`Order: ${SORTS.find((x) => x.key === qa.sort)?.label}`} style={s.sort}>
            <Text style={s.sortText}>{SORTS.find((x) => x.key === qa.sort)?.label}</Text>
            <Icon name="chevronDown" size={15} color={Qa.ink} />
          </Tap>
        )}
      </View>
      {qa.searching ? (
        <View style={s.searchRow}>
          <Icon name="search" size={16} color={Qa.muted} />
          <TextInput value={qa.query} onChangeText={qa.setQuery} autoFocus placeholder="Search names and answers" placeholderTextColor={Qa.muted} style={s.searchInput} accessibilityLabel="Search names and answers" />
        </View>
      ) : null}
      <View style={[s.tabs, phone && s.tabsPhone]} accessibilityRole="tablist">
        {TABS[size].map((t) => {
          const on = qa.tab === t.key;
          return (
            <Tap key={t.key} onPress={() => qa.setTab(t.key)} label={t.label} role="tab" selected={on} style={[s.tab, phone && s.tabPhone]}>
              {t.key === 'helpful' ? <Icon name="star" size={16} color={on ? Qa.blueText : Qa.body} /> : null}
              <Text style={[s.tabText, phone && s.tabTextPhone, on && s.tabTextOn]}>{t.label}</Text>
              {t.key !== 'helpful' ? <Count n={qa.counts[t.key]} on={on} /> : null}
              {on ? <View style={s.underline} /> : null}
            </Tap>
          );
        })}
      </View>
      <Sheet visible={sorting} title="Order the answers" onClose={() => setSorting(false)}>
        {SORTS.map((o) => (
          <Tap
            key={o.key}
            onPress={() => {
              qa.setSort(o.key);
              setSorting(false);
            }}
            label={o.label}
            selected={qa.sort === o.key}
            style={s.menuRow}>
            <Text style={[s.menuText, qa.sort === o.key && s.tabTextOn]}>{o.label}</Text>
          </Tap>
        ))}
      </Sheet>
    </View>
  );
}

function HelpfulPill({ on, onPress, phone }: { on: boolean; onPress: () => void; phone: boolean }) {
  return (
    <Tap onPress={onPress} label={on ? 'Marked helpful' : 'Mark helpful'} checked={on} role="checkbox" style={[s.helpful, phone && s.helpfulPhone, on && s.helpfulOn]}>
      <Icon name={on ? 'starFill' : 'star'} size={phone ? 16 : 15} color={on ? Qa.amber : Qa.body} />
      <Text style={[s.helpfulText, phone && s.helpfulTextPhone, on && s.helpfulTextOn]}>Helpful</Text>
    </Tap>
  );
}

function Composer({ a, qa, size, concepts }: { a: AnswerReview; qa: QaState; size: QaSize; concepts: readonly string[] }) {
  const [replies, setReplies] = useState(false);
  const phone = size === 'phone';
  const first = a.name.split(/\s+/)[0];
  const text = qa.text(a.id);
  const recording = qa.media.recordingFor === a.id;
  const uploading = qa.media.busy === a.id;
  const ready = qa.canSend(a.id) && !recording && !uploading;
  return (
    <>
      <View style={[s.composer, phone && s.composerPhone]}>
        <TextInput
          value={text}
          onChangeText={(v) => qa.type(a.id, v)}
          multiline
          placeholder={`Write feedback for ${first}…`}
          placeholderTextColor={Qa.muted}
          style={[s.composerInput, phone && s.composerInputPhone]}
          accessibilityLabel={`Feedback for ${a.name}`}
        />
        <FeedbackFiles files={qa.media.files(a.id)} onRemove={(m) => qa.media.remove(a.id, m)} />
        {recording ? (
          <View style={s.recordingRow}>
            <RecordingNow elapsedMs={qa.media.elapsedMs} />
          </View>
        ) : null}
        <View style={[s.tools, phone && s.toolsPhone]}>
          <Tap onPress={() => setReplies(true)} label="Quick replies" style={s.tool}>
            <Icon name="chat" size={phone ? 21 : 19} color={Qa.body} />
          </Tap>
          <View style={s.toolRule} />
          <Tap onPress={() => void qa.media.toggleVoice(a.id)} label={recording ? 'Stop recording' : 'Record a voice note'} style={s.tool}>
            <Icon name={recording ? 'stop' : 'mic'} size={phone ? 21 : 19} color={recording ? Qa.red : Qa.body} />
          </Tap>
          <View style={s.toolRule} />
          <Tap onPress={() => void qa.media.attach(a.id)} label="Attach a PDF or picture" disabled={uploading} style={s.tool}>
            <Icon name="paperclip" size={phone ? 21 : 19} color={Qa.body} />
          </Tap>
          <View style={s.flex} />
          <Tap onPress={() => void qa.send(a.id)} label="Send feedback" disabled={!ready || qa.sending === a.id} style={[s.send, phone && s.sendPhone, !ready && s.sendOff]} hoverStyle={s.sendHover}>
            <Icon name="send" size={phone ? 18 : 16} color={Qa.white} />
            <Text style={[s.sendText, phone && s.sendTextPhone]}>{uploading ? 'Uploading…' : qa.sending === a.id ? 'Sending…' : 'Send feedback'}</Text>
          </Tap>
        </View>
      </View>
      <View style={s.privacy}>
        <Icon name="lock" size={phone ? 15 : 13} color={Qa.muted} />
        <Text style={[s.privacyText, phone && s.privacyTextPhone]}>{phone ? `Only ${first} can see this feedback.` : `Only ${first} can see this.`}</Text>
      </View>
      <Sheet visible={replies} title="Quick replies" onClose={() => setReplies(false)}>
        {quickReplies(a, concepts).map((r) => (
          <Tap
            key={r}
            onPress={() => {
              qa.type(a.id, text.trim() ? `${text.trim()} ${r}` : r);
              setReplies(false);
            }}
            label={r}
            style={s.menuRow}>
            <Text style={s.menuText}>{r}</Text>
          </Tap>
        ))}
      </Sheet>
    </>
  );
}

function FeedbackBox({ a, onEdit, phone }: { a: AnswerReview; onEdit: () => void; phone: boolean }) {
  return (
    <View style={[s.given, phone && s.givenPhone]}>
      <View style={s.givenHead}>
        <View style={s.tick}>
          <Icon name="tick" size={11} color={Qa.white} strokeWidth={3} />
        </View>
        <Text style={s.givenTitle}>Your feedback</Text>
        <View style={s.flex} />
        <Tap onPress={onEdit} label="Edit your feedback" style={s.givenEdit}>
          <Icon name="edit" size={15} color={Qa.body} />
          <Text style={s.givenEditText}>Edit</Text>
        </Tap>
      </View>
      {a.feedback ? <Text style={s.givenText}>{a.feedback}</Text> : null}
      <View style={s.givenFiles}>
        <FeedbackFiles files={a.files} />
      </View>
    </View>
  );
}

export function AnswerCard({ a, qa, size, concepts, onMenu }: { a: AnswerReview; qa: QaState; size: QaSize; concepts: readonly string[]; onMenu: (a: AnswerReview) => void }) {
  const phone = size === 'phone';
  const writing = !a.sent || qa.editing(a.id);
  return (
    <View style={[s.card, phone && s.cardPhone]}>
      <View style={s.cardHead}>
        <Avatar name={a.name} size={phone ? 34 : 37} />
        <View style={s.who}>
          <Text style={[s.name, phone && s.namePhone]}>{a.name}</Text>
          <Text style={[s.ago, phone && s.agoPhone]}>{a.ago}</Text>
        </View>
        <HelpfulPill on={a.helpful} onPress={() => void qa.toggleHelpful(a.id)} phone={phone} />
        <Tap onPress={() => onMenu(a)} label={`More for ${a.name}'s answer`} style={s.more}>
          <Icon name="more" size={20} color={Qa.ink} />
        </Tap>
      </View>
      <Text style={[s.body, phone && s.bodyPhone]}>{a.body}</Text>
      {writing ? <Composer a={a} qa={qa} size={size} concepts={concepts} /> : <FeedbackBox a={a} onEdit={() => qa.startEdit(a.id)} phone={phone} />}
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  recordingRow: { flexDirection: 'row', paddingHorizontal: 12, paddingTop: 8 },
  givenFiles: { marginHorizontal: -12 },
  avatar: { alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontWeight: '700' },
  count: { minWidth: 24, height: 22, paddingHorizontal: 7, borderRadius: 11, backgroundColor: Qa.chip, alignItems: 'center', justifyContent: 'center' },
  countOn: { backgroundColor: Qa.blueSoft },
  countText: { color: Qa.body, fontSize: 13, fontWeight: '600' },
  countTextOn: { color: Qa.blueText },
  headWrap: { marginTop: 20 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 9, height: 30 },
  headTitle: { color: Qa.ink, fontSize: 21.5, fontWeight: '800', letterSpacing: -0.2 },
  headTitlePhone: { fontSize: 20 },
  square: { width: 32, height: 30, borderRadius: 7, borderWidth: 1, borderColor: Qa.line, backgroundColor: Qa.white, alignItems: 'center', justifyContent: 'center' },
  squarePhone: { width: 36, height: 32, borderRadius: 9 },
  sort: { height: 30, width: 118, marginLeft: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 11, borderRadius: 7, borderWidth: 1, borderColor: Qa.line, backgroundColor: Qa.white },
  sortText: { color: Qa.ink, fontSize: 13, fontWeight: '500' },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, height: 36, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: Qa.line, backgroundColor: Qa.white },
  searchInput: { flex: 1, height: 34, color: Qa.ink, fontSize: 14 },
  tabs: { flexDirection: 'row', gap: 14, marginTop: 13, borderBottomWidth: 1, borderBottomColor: Qa.line },
  tabsPhone: { justifyContent: 'space-between', gap: 0, marginTop: 14 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 37, paddingHorizontal: 11 },
  tabPhone: { paddingHorizontal: 9, height: 40 },
  tabText: { color: Qa.body, fontSize: 13, fontWeight: '500' },
  tabTextPhone: { fontSize: 14.5 },
  tabTextOn: { color: Qa.blueText, fontSize: 14, fontWeight: '700' },
  underline: { position: 'absolute', left: 0, right: 0, bottom: -1, height: 2.5, borderRadius: 2, backgroundColor: Qa.blue },
  menuRow: { paddingVertical: 12, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: Qa.lineSoft },
  menuText: { color: Qa.ink, fontSize: 15 },
  card: { marginTop: 14, paddingTop: 13, paddingBottom: 12, paddingLeft: 20, paddingRight: 15, borderRadius: 10, borderWidth: 1, borderColor: Qa.line, backgroundColor: Qa.card },
  cardPhone: { marginTop: 10, paddingTop: 12, paddingHorizontal: 13, borderRadius: 12 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  who: { flex: 1, gap: 1 },
  name: { color: Qa.ink, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  namePhone: { fontSize: 16.5, lineHeight: 21, fontWeight: '800' },
  ago: { color: Qa.muted, fontSize: 13, lineHeight: 17 },
  agoPhone: { fontSize: 13.5 },
  helpful: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 26, paddingHorizontal: 11, borderRadius: 13, borderWidth: 1, borderColor: Qa.line, backgroundColor: Qa.white },
  helpfulPhone: { height: 24, paddingHorizontal: 12, borderRadius: 12 },
  helpfulOn: { backgroundColor: Qa.amberSoft, borderColor: Qa.amberLine },
  helpfulText: { color: Qa.body, fontSize: 13.5, fontWeight: '500' },
  helpfulTextPhone: { fontSize: 14 },
  helpfulTextOn: { color: Qa.amberText, fontWeight: '600' },
  more: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: 6 },
  body: { marginTop: 11, color: Qa.ink, fontSize: 14, lineHeight: 19.5 },
  bodyPhone: { marginTop: 10, fontSize: 14.5, lineHeight: 18, letterSpacing: -0.1 },
  composer: { marginTop: 21, borderRadius: 8, borderWidth: 1.5, borderColor: Qa.blue, backgroundColor: Qa.white },
  composerPhone: { marginTop: 12 },
  composerInput: { minHeight: 57, paddingHorizontal: 15, paddingTop: 10, paddingBottom: 8, color: Qa.ink, fontSize: 13.5, lineHeight: 20, textAlignVertical: 'top' },
  composerInputPhone: { minHeight: 45, paddingHorizontal: 9, paddingTop: 6, fontSize: 14.5, lineHeight: 18 },
  tools: { flexDirection: 'row', alignItems: 'center', height: 42, paddingLeft: 8, paddingRight: 6, borderTopWidth: 1, borderTopColor: Qa.lineSoft },
  toolsPhone: { height: 36, paddingLeft: 4, paddingRight: 4 },
  tool: { width: 38, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 6 },
  toolRule: { width: 1, height: 18, backgroundColor: Qa.line },
  send: { flexDirection: 'row', alignItems: 'center', gap: 9, height: 30, paddingHorizontal: 17, borderRadius: 6, backgroundColor: Qa.blue },
  sendPhone: { height: 28, paddingHorizontal: 14, borderRadius: 7, gap: 10 },
  sendOff: { opacity: 0.55 },
  sendHover: { backgroundColor: Qa.blueDeep },
  sendText: { color: Qa.white, fontSize: 13.5, fontWeight: '700' },
  sendTextPhone: { fontSize: 15 },
  privacy: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 6, paddingLeft: 2, minHeight: 18 },
  privacyText: { color: Qa.muted, fontSize: 12 },
  privacyTextPhone: { fontSize: 13.5 },
  given: { marginTop: 15, paddingVertical: 10, paddingHorizontal: 9, borderRadius: 8, backgroundColor: Qa.greenBox },
  givenPhone: { marginTop: 12 },
  givenHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tick: { width: 18, height: 18, borderRadius: 9, backgroundColor: Qa.green, alignItems: 'center', justifyContent: 'center' },
  givenTitle: { color: Qa.green, fontSize: 13.5, fontWeight: '700' },
  givenEdit: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 6, height: 24, borderRadius: 6 },
  givenEditText: { color: Qa.body, fontSize: 14 },
  givenText: { marginTop: 6, color: Qa.ink, fontSize: 13.5, lineHeight: 19 },
});
