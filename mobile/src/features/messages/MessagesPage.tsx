/**
 * Messages workspace (/messages).
 * Its title, ground and insets follow the Accounting page, the design standard (useStandardPage);
 * the lists use the learner side's smaller typography (<Type> / TypeScale), with zero dead spaces,
 * persisted folders (Academic, Events, Announcements, Admissions, Starred, Archived),
 * and an inline New Conversation composer backed by the live Go backend API.
 */
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { PageScroll } from '@/components/shell/PageScroll';
import {
  Button,
  EmptyState,
  ErrorText,
  Field,
  Loading,
  Tap,
  Type,
  useContentWidth,
  useStandardPage,
} from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Panel } from '@/features/learner/home/DashboardKit';
import { useMe } from '@/lib/auth/auth-context';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { PAGE_MAX_WIDTH } from '@/lib/layout';
import { useMarks } from '@/lib/messages/marks';
import {
  type MessageCategory,
  type ThreadSummary,
  useContacts,
  useRecipients,
  useStartThread,
  useThreads,
} from '@/lib/messages/queries';
import { CATEGORY_OPTIONS, type Folder, folderCount, FOLDERS, inFolder, matches } from '@/lib/messages/view';
import { toast } from '@/lib/toast';

import { ConversationList, FolderRail } from './ConversationList';
import { ConversationPane } from './ConversationPane';

/** Room for folders, list, and active conversation side by side. */
const THREE_COLUMNS = 1040;
/** Room for list beside active conversation (folders move to a horizontal bar above). */
const TWO_COLUMNS = 720;
const CARD_MIN = 540;
const CARD_MAX = 720;
const ABOVE_CARD = 196;

export function MessagesPage() {
  const width = useContentWidth();
  const { height } = useWindowDimensions();
  const page = useStandardPage();
  const layout = width >= THREE_COLUMNS ? 'three' : width >= TWO_COLUMNS ? 'two' : 'phone';
  const phone = layout === 'phone';

  const threads = useThreads();
  const me = useMe();
  const marks = useMarks();
  const meName = me.data?.full_name ?? '';
  const children = me.data?.children ?? [];
  const isStaff = me.data?.memberships.some((m) => m.status === 'active' && m.role !== 'student') ?? false;
  const canStart = isStaff || children.length > 0;

  const [folder, setFolder] = useState<Folder>('all');
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<number | null>(null);
  const [keptUnread, setKeptUnread] = useState<readonly number[]>([]);
  const [composeOpen, setComposeOpen] = useState(false);

  const now = useMemo(() => new Date(), []);
  const all = useMemo(() => threads.data ?? [], [threads.data]);

  const unread = (t: ThreadSummary) => inFolder(t, 'unread', marks, meName);
  const totalActive = useMemo(() => folderCount(all, 'all', marks, meName), [all, marks, meName]);
  const totalUnread = useMemo(() => folderCount(all, 'unread', marks, meName), [all, marks, meName]);

  const shown = useMemo(
    () =>
      all.filter(
        (t) =>
          (inFolder(t, folder, marks, meName) || (folder === 'unread' && keptUnread.includes(t.id))) &&
          matches(t, query),
      ),
    [all, folder, marks, meName, keptUnread, query],
  );

  const open = shown.some((t) => t.id === picked) ? picked : (shown[0]?.id ?? null);

  const chooseFolder = (f: Folder) => {
    setFolder(f);
    if (f === 'unread') setKeptUnread(all.filter(unread).map((t) => t.id));
  };

  const openThread = (id: number) =>
    phone ? router.push({ pathname: '/messages/[id]', params: { id: String(id) } }) : setPicked(id);

  const folderLabel = FOLDERS.find((f) => f.key === folder)?.label ?? 'All Messages';
  const empty =
    all.length === 0
      ? 'No conversations yet. Start a conversation to reach a learner’s family or teacher.'
      : query.trim()
        ? `No conversations match "${query.trim()}".`
        : `Nothing in ${folderLabel} yet.`;

  const list = (
    <ConversationList
      threads={shown}
      folderLabel={folderLabel}
      query={query}
      onQuery={setQuery}
      selected={phone ? null : open}
      onOpen={openThread}
      unread={unread}
      marks={marks}
      empty={empty}
      now={now}
      inline={phone}
    />
  );

  const cardHeight = Math.min(CARD_MAX, Math.max(CARD_MIN, height - ABOVE_CARD));

  return (
    <PageScroll style={styles.scroll} contentContainerStyle={[styles.container, page.box]} keyboardShouldPersistTaps="handled">
      {/* The Accounting page's title and line (the design standard). */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Text style={[page.title, styles.pageTitle]} {...PAGE_TITLE}>
            Messages
          </Text>
          <Text style={[TypeScale.bodySecondary, styles.pageSub]}>
            {totalActive} active {totalActive === 1 ? 'conversation' : 'conversations'}
            {totalUnread > 0 ? ` · ${totalUnread} unread` : ' · All caught up'}
          </Text>
        </View>

        <View style={styles.headerActions}>
          {canStart ? (
            <Button
              label="New Conversation"
              icon="plus"
              compact
              onPress={() => setComposeOpen(true)}
            />
          ) : null}
        </View>
      </View>

      {/* Main Aligned Workspace Card */}
      <Panel style={[styles.workspacePanel, !phone && { height: cardHeight }]}>
        {threads.isPending && !threads.data ? (
          <View style={styles.centerBox}>
            <Loading label="Loading conversations" />
          </View>
        ) : threads.isError && !threads.data ? (
          <View style={styles.centerBox}>
            <ErrorText message={threads.error.message} />
            <Button label="Try again" compact variant="secondary" onPress={() => void threads.refetch()} />
          </View>
        ) : phone ? (
          <View style={styles.phoneWrap}>
            <FolderRail threads={all} folder={folder} onFolder={chooseFolder} marks={marks} me={meName} horizontal />
            {list}
          </View>
        ) : (
          <View style={styles.columns}>
            {layout === 'three' ? (
              <View style={styles.railCol}>
                <FolderRail threads={all} folder={folder} onFolder={chooseFolder} marks={marks} me={meName} />
              </View>
            ) : null}

            <View style={[styles.listCol, layout === 'two' && styles.listColTwo]}>
              {layout === 'two' ? (
                <View style={styles.railBar}>
                  <FolderRail
                    threads={all}
                    folder={folder}
                    onFolder={chooseFolder}
                    marks={marks}
                    me={meName}
                    horizontal
                  />
                </View>
              ) : null}
              {list}
            </View>

            <View style={styles.threadCol}>
              {open !== null ? (
                <ConversationPane key={open} threadId={open} meId={me.data?.id} meName={meName} />
              ) : (
                <View style={styles.centerBox}>
                  <EmptyState
                    icon="chat"
                    title="Select a conversation"
                    body={
                      canStart
                        ? 'Pick a thread from the list or start a new conversation with a learner’s family.'
                        : 'Pick a thread from the list to view messages.'
                    }
                    action={
                      canStart ? (
                        <Button
                          label="New Conversation"
                          icon="plus"
                          compact
                          onPress={() => setComposeOpen(true)}
                        />
                      ) : undefined
                    }
                  />
                </View>
              )}
            </View>
          </View>
        )}
      </Panel>

      {/* Inline New Conversation Sheet */}
      <NewConversationSheet
        visible={composeOpen}
        isStaff={isStaff}
        onClose={() => setComposeOpen(false)}
        onCreated={(id) => {
          setComposeOpen(false);
          setFolder('all');
          if (phone) router.push({ pathname: '/messages/[id]', params: { id: String(id) } });
          else setPicked(id);
        }}
      />
    </PageScroll>
  );
}

function NewConversationSheet({
  visible,
  isStaff,
  onClose,
  onCreated,
}: {
  visible: boolean;
  isStaff: boolean;
  onClose: () => void;
  onCreated: (threadId: number) => void;
}) {
  const me = useMe();
  const children = me.data?.children ?? [];
  const isParentMode = !isStaff && children.length > 0;

  const recipients = useRecipients(visible && isStaff);
  const [studentId, setStudentId] = useState<number | null>(null);
  const effectiveStudent = isParentMode
    ? (studentId ?? children[0]?.user_id ?? null)
    : (studentId ?? recipients.data?.[0]?.id ?? null);

  const contacts = useContacts(visible && isParentMode ? effectiveStudent : null);
  const [staffId, setStaffId] = useState<number | null>(null);
  const effectiveStaff = isParentMode ? (staffId ?? contacts.data?.[0]?.id ?? null) : null;

  const [category, setCategory] = useState<MessageCategory>('academic');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const start = useStartThread();

  const ready =
    effectiveStudent !== null &&
    subject.trim() !== '' &&
    body.trim() !== '' &&
    (!isParentMode || effectiveStaff !== null);

  const send = async () => {
    if (!ready || effectiveStudent === null) return;
    const sent = await start.submit({
      student: effectiveStudent,
      staff: effectiveStaff ?? undefined,
      subject: subject.trim(),
      category,
      body: body.trim(),
    });
    if (sent.status === 'done') {
      setSubject('');
      setBody('');
      setCategory('academic');
      toast('Conversation started.');
      onCreated(sent.value.id);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="New Conversation">
      <View style={styles.sheetBody}>
        <Type role="meta">
          {isParentMode
            ? 'Write to one of your child’s teachers or school leaders.'
            : 'Choose a learner to message their family and keep a clear record.'}
        </Type>

        {isStaff ? (
          <View style={styles.sheetField}>
            <Type role="label">Learner & Family</Type>
            {recipients.isPending ? (
              <Loading label="Loading your learners" />
            ) : recipients.isError ? (
              <ErrorText message={recipients.error.message} />
            ) : recipients.data.length === 0 ? (
              <Type role="meta">No enrolled learners found in your active classes yet.</Type>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipList}>
                {recipients.data.map((r) => {
                  const on = effectiveStudent === r.id;
                  return (
                    <Tap
                      key={r.id}
                      hint="Writes about this learner"
                      selected={on}
                      onPress={() => setStudentId(r.id)}
                      style={[styles.choiceChip, on && styles.choiceChipOn]}>
                      <Text style={[TypeScale.label, { color: on ? Maple.blue : Maple.navy }]}>{r.name}</Text>
                      {r.class_name ? (
                        <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.muted }]}>
                          {r.class_name}
                        </Text>
                      ) : null}
                    </Tap>
                  );
                })}
              </ScrollView>
            )}
          </View>
        ) : (
          <>
            {children.length > 1 ? (
              <View style={styles.sheetField}>
                <Type role="label">Child</Type>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipList}>
                  {children.map((c) => {
                    const on = effectiveStudent === c.user_id;
                    return (
                      <Tap
                        key={c.user_id}
                        label={c.full_name}
                        selected={on}
                        onPress={() => {
                          setStudentId(c.user_id);
                          setStaffId(null);
                        }}
                        style={[styles.choiceChip, on && styles.choiceChipOn]}>
                        <Text style={[TypeScale.label, { color: on ? Maple.blue : Maple.navy }]}>{c.full_name}</Text>
                      </Tap>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}
            <View style={styles.sheetField}>
              <Type role="label">Teacher or Leader</Type>
              {contacts.isPending ? (
                <Loading label="Loading teachers" />
              ) : contacts.isError ? (
                <ErrorText message={contacts.error.message} />
              ) : (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipList}>
                  {(contacts.data ?? []).map((c) => {
                    const on = effectiveStaff === c.id;
                    return (
                      <Tap
                        key={c.id}
                        label={c.name}
                        selected={on}
                        onPress={() => setStaffId(c.id)}
                        style={[styles.choiceChip, on && styles.choiceChipOn]}>
                        <Text style={[TypeScale.label, { color: on ? Maple.blue : Maple.navy }]}>{c.name}</Text>
                      </Tap>
                    );
                  })}
                </ScrollView>
              )}
            </View>
          </>
        )}

        <View style={styles.sheetField}>
          <Type role="label">Folder / Topic</Type>
          <View style={styles.catRow}>
            {CATEGORY_OPTIONS.map((c) => {
              const on = category === c.key;
              return (
                <Tap
                  key={c.key}
                  label={c.label}
                  selected={on}
                  onPress={() => setCategory(c.key)}
                  style={[styles.catChip, on && styles.catChipOn]}>
                  <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.body }]}>{c.label}</Text>
                </Tap>
              );
            })}
          </View>
        </View>

        <Field
          label="Subject"
          value={subject}
          onChangeText={setSubject}
          maxLength={200}
          placeholder="e.g. Weekly Mathematics progress"
        />

        <Field
          label="Message"
          value={body}
          onChangeText={setBody}
          multiline
          maxLength={4000}
          placeholder="Write your message…"
        />

        <ErrorText message={start.error?.message} />

        <Button
          label="Send Message"
          busyLabel="Sending…"
          icon="send"
          busy={start.busy}
          disabled={!ready}
          onPress={() => void send()}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: Maple.canvas },
  // The insets come from the standard's page box (useStandardPage).
  container: {
    width: '100%',
    maxWidth: PAGE_MAX_WIDTH,
    alignSelf: 'center',
    paddingBottom: Space.lg,
    gap: Space.md,
  },
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  headerLeft: { flex: 1, minWidth: 220, gap: 2 },
  pageTitle: { color: Maple.navy },
  pageSub: { color: Maple.secondary },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },

  workspacePanel: { padding: Space.md },
  centerBox: {
    flex: 1,
    minHeight: 280,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Space.sm,
  },
  phoneWrap: { gap: Space.sm },

  columns: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: Space.md,
  },
  railCol: {
    width: 210,
    paddingRight: Space.md,
    borderRightWidth: 1,
    borderRightColor: Maple.border,
  },
  listCol: {
    width: 320,
    paddingRight: Space.md,
    borderRightWidth: 1,
    borderRightColor: Maple.border,
  },
  listColTwo: { width: 310 },
  railBar: { paddingBottom: Space.sm },
  threadCol: { flex: 1, minWidth: 0 },

  sheetBody: { gap: Space.sm },
  sheetField: { gap: Space.xs },
  chipList: { gap: Space.xs },
  choiceChip: {
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    gap: 2,
  },
  choiceChipOn: {
    backgroundColor: Maple.blueSelected,
    borderColor: Maple.blueLine,
  },
  catRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  catChip: {
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  catChipOn: {
    backgroundColor: Maple.blueSelected,
    borderColor: Maple.blueLine,
  },
});
