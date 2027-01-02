import Head from 'expo-router/head';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, Button, ErrorText, Loading, Tap, Type } from '@/components/ui';
import { AboveKeyboard } from '@/components/ui/AboveKeyboard';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { API_URL } from '@/lib/api/client';
import { fileSize } from '@/lib/format/file-size';
import { flipStar, markOpened, useMarks } from '@/lib/messages/marks';
import { type Thread, useReply, useThread, useUpdateThreadState } from '@/lib/messages/queries';
import { byDay, categoryLabel, clock } from '@/lib/messages/view';
import { toast } from '@/lib/toast';

import { Monogram } from './ConversationList';

const QUICK_REPLIES = [
  'Thanks for reaching out!',
  'Let’s review this in our next class.',
  'Great progress this week!',
  'I’ll share an extra practice sheet.',
] as const;

interface PaneProps {
  threadId: number;
  /** The signed-in person: their messages sit on the right. */
  meId: number | undefined;
  meName: string;
  /** Shows a Back button in the header (when opened on its own screen). */
  onBack?: () => void;
}

/** One conversation: compact header with star/archive controls, day-grouped messages, quick replies, and composer. */
export function ConversationPane({ threadId, meId, meName, onBack }: PaneProps) {
  const thread = useThread(threadId);
  const updateState = useUpdateThreadState();
  const last = thread.data?.messages[thread.data.messages.length - 1]?.created_at;

  useEffect(() => {
    if (last) markOpened(threadId, last);
  }, [threadId, last]);

  if (thread.isPending) return <Loading label="Opening conversation" />;
  if (thread.isError) {
    return (
      <View style={styles.errorState}>
        {/* On its own page the failure names the page (audit D-41). */}
        {onBack ? (
          <Type role="sectionTitle" pageTitle>
            This conversation can’t be opened
          </Type>
        ) : null}
        <ErrorText message={thread.error.message} />
      </View>
    );
  }
  const t = thread.data;

  const toggleStar = () => {
    const next = !t.starred;
    flipStar(t.id);
    updateState.mutate(
      { threadId: t.id, starred: next },
      {
        onSuccess: () => toast(next ? 'Starred conversation.' : 'Removed star.'),
        onError: () => toast('Could not update star.'),
      },
    );
  };

  const toggleArchive = () => {
    const next = !t.archived;
    updateState.mutate(
      { threadId: t.id, archived: next },
      {
        onSuccess: () => toast(next ? 'Moved to Archived.' : 'Restored to inbox.'),
        onError: () => toast('Could not update archive status.'),
      },
    );
  };

  return (
    <AboveKeyboard style={styles.pane}>
      <Header
        t={t}
        onBack={onBack}
        busy={updateState.isPending}
        onToggleStar={toggleStar}
        onToggleArchive={toggleArchive}
      />
      <Body t={t} meId={meId} meName={meName} />
      {t.can_reply ? (
        <Composer threadId={t.id} />
      ) : (
        <View style={styles.readOnlyBar}>
          <Icon name="lock" size={13} color={Maple.muted} />
          <Type role="meta" style={styles.flexOne}>
            Safeguarding view — school leaders can read conversations, while teachers and families reply.
          </Type>
        </View>
      )}
    </AboveKeyboard>
  );
}

function Header({
  t,
  onBack,
  busy,
  onToggleStar,
  onToggleArchive,
}: {
  t: Thread;
  onBack?: () => void;
  busy: boolean;
  onToggleStar: () => void;
  onToggleArchive: () => void;
}) {
  const marks = useMarks();
  const starred = typeof t.starred === 'boolean' ? t.starred : marks.starred.includes(t.id);
  const archived = Boolean(t.archived);

  return (
    <View style={styles.head}>
      {onBack ? (
        <Tap label="Back to messages" onPress={onBack} style={styles.iconAction}>
          <Icon name="chevronLeft" size={16} color={Maple.navy} />
        </Tap>
      ) : null}

      <Monogram name={t.student.name} size={40} strong />

      <View style={styles.headText}>
        <View style={styles.headTitleRow}>
          {/* On its own page the subject is the page's heading and title (audit D-40, D-41). */}
          {onBack ? (
            <Head>
              <title>{`${t.subject} · Maple`}</title>
            </Head>
          ) : null}
          <Type role="cardTitle" lines={1} style={styles.headTitle} pageTitle={Boolean(onBack)}>
            {t.subject}
          </Type>
          <Badge label={categoryLabel(t.category)} tone="info" />
        </View>
        <Type role="meta" lines={1}>
          {t.student.name}
          {t.class_name ? ` · ${t.class_name}` : ''}
          {` · ${t.staff.name}`}
        </Type>
      </View>

      <View style={styles.headActions}>
        <Tap
          label={starred ? 'Unstar conversation' : 'Star conversation'}
          selected={starred}
          disabled={busy}
          onPress={onToggleStar}
          style={[styles.iconAction, starred && styles.iconActionStar]}>
          <Icon name="star" size={15} color={starred ? Maple.warningText : Maple.muted} />
        </Tap>
        <Tap
          label={archived ? 'Restore from archive' : 'Archive conversation'}
          selected={archived}
          disabled={busy}
          onPress={onToggleArchive}
          style={[styles.iconAction, archived && styles.iconActionOn]}>
          <Icon name="folder" size={15} color={archived ? Maple.blue : Maple.muted} />
        </Tap>
      </View>
    </View>
  );
}

function Body({ t, meId, meName }: { t: Thread; meId: number | undefined; meName: string }) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  return (
    <ScrollView keyboardShouldPersistTaps="handled"
      ref={scroll}
      style={styles.flex}
      contentContainerStyle={styles.body}
      showsVerticalScrollIndicator={false}
      // The thread scrolls but holds nothing to tab to, so it takes focus itself for keyboard scrolling (axe scrollable-region-focusable).
      focusable
      role="log"
      accessibilityLabel="Messages"
      onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}>
      {t.messages.length === 0 ? <Type role="meta" style={styles.day}>No messages yet.</Type> : null}
      {byDay(t.messages).map((d) => (
        <View key={d.key} style={styles.dayGroup}>
          <View style={styles.dayBadge}>
            <Type role="meta">{d.label}</Type>
          </View>
          {d.messages.map((m) => {
            const mine = m.author.id === meId || (meName !== '' && m.author.name === meName);
            return (
              <View
                key={m.id}
                style={[styles.msg, mine && styles.msgMine]}
                // A message with a file isn't read as one piece, so the file can be reached and opened.
                accessible={!m.file}
                accessibilityLabel={`${mine ? 'You' : m.author.name}, ${clock(m.created_at)}: ${m.body}`}>
                <Monogram name={mine ? meName || m.author.name : m.author.name} size={30} strong={mine} />
                <View style={[styles.msgCol, mine && styles.msgColMine]}>
                  <View style={[styles.msgMeta, mine && styles.msgMetaMine]}>
                    <Text style={[TypeScale.meta, styles.author]}>{mine ? 'You' : m.author.name}</Text>
                    <Text style={[TypeScale.meta, { color: Maple.muted }]}>{clock(m.created_at)}</Text>
                  </View>
                  <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}>
                    <Text style={[TypeScale.bodySecondary, { color: mine ? Maple.white : Maple.navy }]}>{m.body}</Text>
                  </View>
                  {m.file ? <SentFile file={m.file} /> : null}
                </View>
              </View>
            );
          })}
        </View>
      ))}
    </ScrollView>
  );
}

/** The PDF or picture sent with a message, as the parent's page shows it. */
function SentFile({ file }: { file: NonNullable<Thread['messages'][number]['file']> }) {
  return (
    <Tap label={`Open ${file.name}`} onPress={() => void Linking.openURL(`${API_URL}${file.url}`)} style={styles.file}>
      <Icon name="doc" size={16} color={Maple.blue} />
      <View style={styles.fileText}>
        <Type role="bodySecondary" lines={1}>{file.name}</Type>
        <Type role="meta">{fileSize(file.size_bytes)}</Type>
      </View>
    </Tap>
  );
}

function Composer({ threadId }: { threadId: number }) {
  const [text, setText] = useState('');
  const reply = useReply(threadId);
  const empty = text.trim() === '';

  const send = async () => {
    if (empty || reply.busy) return;
    const sent = await reply.submit(text.trim());
    if (sent.status === 'done') setText('');
  };

  const applyQuick = (template: string) => {
    setText((prev) => (prev.trim() ? `${prev.trim()} ${template}` : template));
  };

  return (
    <View style={styles.composeWrap}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickRow}>
        {QUICK_REPLIES.map((q) => (
          <Tap key={q} label={q} onPress={() => applyQuick(q)} style={styles.quickChip}>
            <Text style={[TypeScale.meta, { color: Maple.body }]}>{q}</Text>
          </Tap>
        ))}
      </ScrollView>

      <ErrorText message={reply.error?.message} />

      <View style={styles.compose}>
        <TextInput
          style={styles.input}
          value={text}
          onChangeText={setText}
          placeholder="Write a reply..."
          placeholderTextColor={Maple.muted}
          accessibilityLabel="Reply"
          maxLength={4000}
          onSubmitEditing={send}
          returnKeyType="send"
        />
        <Button
          label="Send"
          icon="send"
          compact
          busy={reply.busy}
          disabled={empty}
          onPress={() => void send()}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  errorState: { gap: Space.sm },
  flex: { flex: 1 },
  flexOne: { flex: 1, minWidth: 0 },
  pane: { flex: 1, minWidth: 0, justifyContent: 'space-between' },

  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    paddingBottom: Space.sm,
    borderBottomWidth: 1,
    borderBottomColor: Maple.border,
  },
  headText: { flex: 1, minWidth: 0, gap: 2 },
  headTitleRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  headTitle: { flexShrink: 1 },
  headActions: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  iconAction: {
    width: 32,
    height: 32,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconActionStar: {
    backgroundColor: Maple.warningSoft,
    borderColor: Maple.warning,
  },
  iconActionOn: {
    backgroundColor: Maple.blueSelected,
    borderColor: Maple.blueLine,
  },

  body: { paddingVertical: Space.md, gap: Space.md },
  dayGroup: { gap: Space.sm },
  day: { alignSelf: 'center' },
  dayBadge: {
    alignSelf: 'center',
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xxs,
    borderRadius: Radii.pill,
    backgroundColor: Maple.canvas,
  },
  msg: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.xs, maxWidth: '84%' },
  msgMine: { flexDirection: 'row-reverse', alignSelf: 'flex-end' },
  msgCol: { flexShrink: 1, gap: Space.xxs },
  msgColMine: { alignItems: 'flex-end' },
  msgMeta: { flexDirection: 'row', alignItems: 'baseline', gap: Space.xs },
  msgMetaMine: { flexDirection: 'row-reverse' },
  author: { color: Maple.navy },
  bubble: {
    paddingVertical: Space.xs,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.card,
  },
  bubbleTheirs: {
    backgroundColor: Maple.blueSoft,
    borderTopLeftRadius: Radii.control,
  },
  bubbleMine: {
    backgroundColor: Maple.blue,
    borderTopRightRadius: Radii.control,
  },

  file: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    maxWidth: 280,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  fileText: { flexShrink: 1, minWidth: 0 },

  readOnlyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingTop: Space.sm,
    borderTopWidth: 1,
    borderTopColor: Maple.border,
  },

  composeWrap: {
    gap: Space.xs,
    paddingTop: Space.sm,
    borderTopWidth: 1,
    borderTopColor: Maple.border,
  },
  quickRow: { gap: Space.xs },
  quickChip: {
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xxs,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.canvas,
  },
  compose: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  input: {
    flex: 1,
    minWidth: 0,
    height: 38,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.canvas,
    color: Maple.navy,
    fontSize: TypeScale.bodySecondary.fontSize,
  },
});
