/**
 * The squad's discussion of this activity: the teacher's pinned question, the thread with its replies, and the
 * learner's own message. It is closed until the teacher's release point, and nothing is shown as sent until the
 * server has stored it. Where the learner may read but not write, the thread says why in place of the message box.
 */
import { router } from 'expo-router';
import { type ComponentRef, type RefObject, useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { ControlHeight, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { MAX_MESSAGE } from '@/lib/squad';

import { type Discussion, type Message, takesFiles } from './activity-page';
import { ui } from './page-style';
import { Chip, Face, IconTap, LinkButton, PageButton, PageCard } from './parts';
import type { ActivityPageState } from './useActivityPage';

type Box = ComponentRef<typeof TextInput>;

const SYMBOLS = ['×', '÷', '%', '²', '√', '≤', '≥', '≠', 'π'] as const;
const FACES = ['🙂', '👍', '🎉', '🤔', '💡', '🙏'] as const;

const open = (href: string) => (href.startsWith('/') ? router.push(href as never) : void Linking.openURL(href));

interface BubbleProps {
  readonly message: Message;
  /** Start a reply in this message's thread; a reply to a reply joins the same thread. None where the learner may not write. */
  readonly onReply: (() => void) | null;
  readonly nested?: boolean;
}

function Bubble({ message, onReply, nested = false }: BubbleProps) {
  return (
    <View style={[styles.message, nested && styles.nested]}>
      <Face face={message.face} name={message.author} size={nested ? 40 : 48} />
      <View style={[ui.grow, ui.stackTight]}>
        <View style={ui.wrap}>
          <Text style={ui.label}>{message.author}</Text>
          {message.teacher ? <Chip label="Teacher" tone="info" /> : null}
          <Text style={ui.quiet}>{message.time}</Text>
        </View>
        <Text style={styles.body}>{message.text}</Text>
        {message.file ? (
          <Tap onPress={() => open(message.file?.href ?? '')} disabled={!message.file.href} label={`Open ${message.file.name}`} role="link" style={styles.file}>
            <Icon name="doc" size={18} color={Maple.blueText} />
            <Text style={ui.link}>{message.file.name}</Text>
          </Tap>
        ) : null}
        {onReply ? (
          <Tap onPress={onReply} label={`Reply to ${message.author}`} style={styles.reply}>
            <Icon name="reply" size={16} color={Maple.blueText} />
            <Text style={ui.link}>Reply</Text>
          </Tap>
        ) : null}
        {message.replies.length > 0 ? (
          <View style={styles.replies}>
            {message.replies.map((r) => (
              <Bubble key={r.id} message={r} onReply={onReply} nested />
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** Whether a message, or one of its replies, has the words being searched for. */
function has(message: Message, words: string): boolean {
  const q = words.trim().toLowerCase();
  return !q || `${message.author} ${message.text}`.toLowerCase().includes(q) || message.replies.some((r) => has(r, q));
}

function Composer({ s, replyTo, onDone, box }: { s: ActivityPageState; replyTo: Message | null; onDone: () => void; box: RefObject<Box | null> }) {
  const [text, setText] = useState('');
  const [tray, setTray] = useState<'symbols' | 'faces' | null>(null);
  const [failed, setFailed] = useState('');
  const attach = takesFiles(s.view.support, 'discussion') ? s.attach : null;
  const send = async () => {
    setFailed('');
    try {
      await s.actions.post(text.trim(), replyTo?.id ?? null);
      setText('');
      onDone();
    } catch (e) {
      setFailed(e instanceof Error && e.message ? e.message : 'Not sent. Check your connection and try again.');
    }
  };
  return (
    <View style={ui.stack}>
      {replyTo ? (
        <View style={ui.between}>
          <Text style={ui.quiet}>{`Replying to ${replyTo.author}`}</Text>
          <LinkButton label="Cancel reply" icon="close" onPress={onDone} />
        </View>
      ) : null}
      {tray ? (
        <View style={ui.wrap}>
          {(tray === 'symbols' ? SYMBOLS : FACES).map((c) => (
            <Tap key={c} onPress={() => setText((t) => `${t}${c}`)} label={`Add ${c}`} style={styles.key} hoverStyle={styles.keyHover}>
              <Text style={ui.label}>{c}</Text>
            </Tap>
          ))}
        </View>
      ) : null}
      {failed ? (
        <Text style={ui.error} accessibilityLiveRegion="polite">
          {failed}
        </Text>
      ) : null}
      <View style={styles.composer}>
        <TextInput ref={box} style={styles.composerInput} value={text} onChangeText={setText} placeholder="Share your thinking or ask a question..." placeholderTextColor={Maple.muted} accessibilityLabel="Your message to the squad" multiline maxLength={MAX_MESSAGE} />
        <View style={[ui.between, ui.line, styles.composerTools]}>
          <View style={ui.row}>
            {attach ? <IconTap icon="paperclip" label="Attach a file" onPress={() => attach('discussion', 'file')} /> : null}
            {attach ? <IconTap icon="camera" label="Take a photo of your work" onPress={() => attach('discussion', 'camera')} /> : null}
            <Tap onPress={() => setTray(tray === 'symbols' ? null : 'symbols')} label="Maths symbols" expanded={tray === 'symbols'} style={styles.fx} hoverStyle={styles.keyHover}>
              <Text style={styles.fxText}>fx</Text>
            </Tap>
            <IconTap icon="smile" label="Add a face" onPress={() => setTray(tray === 'faces' ? null : 'faces')} />
          </View>
          <PageButton label="Send" trailing="send" disabled={!text.trim()} onPress={send} />
        </View>
      </View>
    </View>
  );
}

/** "Report a problem": the class's teacher is told; other members never see it. */
function Report({ s, visible, onClose }: { s: ActivityPageState; visible: boolean; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [state, setState] = useState<'writing' | 'sent'>('writing');
  const [failed, setFailed] = useState('');
  const report = s.actions.reportProblem;
  if (!report) return null;
  const send = async () => {
    setFailed('');
    try {
      await report(reason.trim());
      setState('sent');
    } catch (e) {
      setFailed(e instanceof Error && e.message ? e.message : 'Not sent. Check your connection and try again.');
    }
  };
  return (
    <Sheet visible={visible} title="Report a problem" onClose={onClose}>
      {state === 'sent' ? (
        <Text style={ui.text}>Your report has gone to your teacher. Other members of the squad cannot see it.</Text>
      ) : (
        <>
          <Text style={ui.text}>Tell your teacher what is wrong in this discussion. Other members of the squad cannot see your report.</Text>
          <TextInput style={[ui.input, ui.inputTall]} multiline value={reason} onChangeText={setReason} placeholder="What happened?" placeholderTextColor={Maple.muted} accessibilityLabel="What happened?" maxLength={MAX_MESSAGE} />
          {failed ? <Text style={ui.error}>{failed}</Text> : null}
          <PageButton label="Send report" disabled={!reason.trim()} onPress={send} />
        </>
      )}
    </Sheet>
  );
}

function Thread({ s, talk, write }: { s: ActivityPageState; talk: Discussion; write: number }) {
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [searching, setSearching] = useState(false);
  const [words, setWords] = useState('');
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState(false);
  const box = useRef<Box | null>(null);
  const shown = talk.messages.filter((m) => has(m, words));
  const readOnly = talk.writeClosed !== '';
  // "Write reflection" beside the thread brings the learner to their message box.
  useEffect(() => {
    if (write > 0) box.current?.focus();
  }, [write]);
  const reply = (m: Message) => {
    setReplyTo(m);
    box.current?.focus();
  };
  return (
    <PageCard
      title="Study Squad discussion"
      icon="chat"
      wide
      beside={
        talk.online > 0 ? (
          <View style={ui.row}>
            <View style={styles.onlineDot} />
            <Text style={ui.text}>{`${talk.online} online`}</Text>
          </View>
        ) : null
      }
      aside={
        <View style={ui.row}>
          <IconTap icon="search" label="Search the discussion" onPress={() => setSearching((v) => !v)} />
          {s.actions.reportProblem ? <IconTap icon="more" label="Discussion options" onPress={() => setMenu((v) => !v)} /> : null}
        </View>
      }>
      {menu ? (
        <View style={styles.menu}>
          <LinkButton label="Report a problem" icon="flag" lead onPress={() => setReporting(true)} />
        </View>
      ) : null}
      <Report s={s} visible={reporting} onClose={() => setReporting(false)} />
      {searching ? <TextInput style={ui.input} value={words} onChangeText={setWords} placeholder="Search messages..." placeholderTextColor={Maple.muted} accessibilityLabel="Search messages" autoFocus /> : null}
      {talk.pinned ? (
        <View style={styles.pinned}>
          <Icon name="pushPin" size={20} color={Maple.navy} />
          <Face face={talk.pinned.face} name={talk.pinned.by} size={44} />
          <View style={[ui.grow, ui.stackTight]}>
            <Text style={ui.quiet}>{`Pinned by ${talk.pinned.by}`}</Text>
            <Text style={styles.pinnedText}>{talk.pinned.text}</Text>
          </View>
        </View>
      ) : null}
      {shown.length === 0 ? <Text style={ui.text}>{words.trim() ? 'No message has those words.' : readOnly ? 'Nobody has written yet.' : 'Nobody has written yet. Share your thinking to start the discussion.'}</Text> : null}
      {shown.map((m, i) => (
        <View key={m.id} style={i > 0 ? [ui.line, styles.divided] : null}>
          <Bubble message={m} onReply={readOnly ? null : () => reply(m)} />
        </View>
      ))}
      {readOnly ? (
        <View style={[ui.line, styles.readOnly]}>
          <Icon name="lock" size={18} color={Maple.secondary} />
          <Text style={[ui.quiet, ui.grow]}>{talk.writeClosed}</Text>
        </View>
      ) : (
        <Composer s={s} replyTo={replyTo} onDone={() => setReplyTo(null)} box={box} />
      )}
    </PageCard>
  );
}

function Closed({ why }: { why: string }) {
  return (
    <PageCard title="Study Squad discussion" wide>
      <View style={styles.closed}>
        <Icon name="lock" size={28} color={Maple.secondary} />
        <Text style={[ui.text, styles.closedText]}>{why}</Text>
      </View>
    </PageCard>
  );
}

/** In place of an open thread that is not read yet, or could not be read. */
function Waiting({ waiting }: { waiting: NonNullable<Discussion['waiting']> }) {
  const retry = waiting.retry;
  return (
    <PageCard title="Study Squad discussion" icon="chat" wide>
      <View style={styles.closed}>
        <Text style={[ui.text, styles.closedText]} accessibilityLiveRegion="polite">
          {waiting.text}
        </Text>
        {retry ? <PageButton label="Try again" look="quiet" onPress={retry} /> : null}
      </View>
    </PageCard>
  );
}

export function DiscussionTab({ s, talk, write }: { s: ActivityPageState; talk: Discussion; write: number }) {
  if (talk.closed) return <Closed why={talk.closed} />;
  return talk.waiting ? <Waiting waiting={talk.waiting} /> : <Thread s={s} talk={talk} write={write} />;
}

/** Beside the discussion: who is in the squad, the live session, what was shared and the learner's next step. */
export function DiscussionSide({ s, talk, onWrite }: { s: ActivityPageState; talk: Discussion; onWrite: () => void }) {
  const [members, setMembers] = useState(false);
  const squad = s.view.squad;
  const live = talk.live;
  return (
    <>
      {squad ? (
        <PageCard title={squad.name} icon="people">
          <Text style={ui.text}>{`Study Squad · ${squad.members} ${squad.members === 1 ? 'member' : 'members'}`}</Text>
          <View style={ui.between}>
            <View style={ui.wrap}>
              {talk.members.map((m, i) => (
                <View key={`${m.name}-${i}`}>
                  <Face face={m.face} name={m.name} size={44} />
                  {m.online ? <View style={styles.memberDot} /> : null}
                </View>
              ))}
            </View>
            <Tap onPress={() => setMembers(true)} label="View members" role="link" style={styles.reply}>
              <Text style={[ui.link, styles.underlined]}>View members</Text>
            </Tap>
          </View>
          <Sheet visible={members} title={`${squad.name} members`} onClose={() => setMembers(false)}>
            {talk.members.map((m, i) => (
              <View key={`${m.name}-${i}`} style={ui.row}>
                <Face face={m.face} name={m.name} size={40} />
                <Text style={[ui.label, ui.grow]}>{m.name}</Text>
                {m.online === null ? null : <Text style={ui.quiet}>{m.online ? 'Online' : 'Away'}</Text>}
              </View>
            ))}
          </Sheet>
        </PageCard>
      ) : null}
      {live ? (
        <View style={[ui.card, styles.live]}>
          <View style={ui.wrap}>
            <Icon name="video" size={22} color={Maple.blue} />
            <Text style={ui.label}>{live.provider}</Text>
            {live.state ? <Chip label={live.state} tone="good" /> : null}
          </View>
          <Text style={ui.title}>{live.title}</Text>
          <View style={ui.row}>
            <Icon name="clock" size={18} color={Maple.secondary} />
            <Text style={ui.text}>{live.time}</Text>
          </View>
          <PageButton label="Join live discussion" icon="video" block disabled={!live.href} onPress={() => open(live.href)} />
        </View>
      ) : null}
      {talk.resources.length > 0 ? (
        <PageCard title="Shared resources" icon="layers">
          <View>
            {talk.resources.map((r, i) => (
              <Tap key={r.title} onPress={() => open(r.href)} disabled={!r.href} label={`Open ${r.title}`} role="link" style={[styles.resource, i > 0 && ui.line]} hoverStyle={styles.resourceHover}>
                <Icon name={r.icon} size={20} color={Maple.blue} />
                <Text style={[ui.text, ui.grow]}>{r.title}</Text>
                <Icon name="chevronRight" size={18} color={Maple.secondary} />
              </Tap>
            ))}
          </View>
        </PageCard>
      ) : null}
      {talk.nextStep && !talk.closed && !talk.writeClosed && !talk.waiting ? (
        <PageCard title="Your next step" icon="target">
          <Text style={ui.text}>{talk.nextStep}</Text>
          <PageButton label="Write reflection" icon="edit" look="quiet" block onPress={onWrite} />
        </PageCard>
      ) : null}
    </>
  );
}

const DOT = 10;
const MEMBER_DOT = 12;

const styles = StyleSheet.create({
  onlineDot: { width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: Maple.success },
  pinned: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, padding: Space.md, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.blueLine, backgroundColor: Maple.blueSoft },
  pinnedText: { ...TypeScale.body, fontWeight: '700', color: Maple.navy },
  menu: { alignItems: 'flex-end' },
  divided: { marginTop: Space.xs, paddingTop: Space.xs },
  replies: { marginTop: Space.xs, paddingLeft: Space.sm, borderLeftWidth: 2, borderLeftColor: Maple.border },
  underlined: { textDecorationLine: 'underline' },
  message: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm, paddingTop: Space.xs },
  nested: { paddingTop: Space.sm },
  body: { ...TypeScale.body, color: Maple.navy },
  file: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, alignSelf: 'flex-start', paddingHorizontal: Space.sm, minHeight: ControlHeight.compact, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  reply: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, alignSelf: 'flex-start', minHeight: 28 },
  composer: { borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.surface },
  composerInput: { ...TypeScale.bodySecondary, minHeight: 56, paddingHorizontal: Space.md, paddingVertical: Space.sm, color: Maple.navy },
  composerTools: { paddingHorizontal: Space.sm, paddingVertical: Space.xs },
  fx: { width: ControlHeight.compact, height: ControlHeight.compact, borderRadius: Radii.control, alignItems: 'center', justifyContent: 'center' },
  fxText: { ...TypeScale.label, fontStyle: 'italic', fontWeight: '700', color: Maple.secondary },
  key: { minWidth: ControlHeight.compact, height: ControlHeight.compact, paddingHorizontal: Space.xs, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.surface },
  keyHover: { backgroundColor: Maple.blueSoft },
  readOnly: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingTop: Space.sm },
  closed: { alignItems: 'center', gap: Space.sm, paddingVertical: Space.xxl },
  closedText: { textAlign: 'center', maxWidth: 420 },
  memberDot: { position: 'absolute', right: 0, bottom: 0, width: MEMBER_DOT, height: MEMBER_DOT, borderRadius: MEMBER_DOT / 2, borderWidth: 2, borderColor: Maple.surface, backgroundColor: Maple.success },
  live: { borderColor: Maple.blueLine, backgroundColor: Maple.blueSoft },
  resource: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: ControlHeight.touch },
  resourceHover: { backgroundColor: Maple.blueSoft },
});
