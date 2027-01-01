import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { AboveKeyboard } from '@/components/ui/AboveKeyboard';
import { ParentDesk } from '@/features/portal/PortalFrame';
import { Btn, Card, UnderTabs } from '@/features/portal/PortalParts';
import type { ChatMessage, MessageContact, ParentMessagesData, ParentMessagesPortalData, Thread } from '@/features/portal/portalTypes';
import { BLUE, BODY, CANVAS, LINE, MUTED, NAVY, PAGE_TITLE_TYPE, PAGE_TITLE_TYPE_PHONE, PHONE_INSET, SELECT, WHITE } from '@/features/portal/tokens';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { fileSize } from '@/lib/format/file-size';
import type { LocalFile } from '@/lib/network/feedback-media';

import type { ParentMessagesLive } from './messages-data';
import { StartMessage } from './StartMessage';
import {
  AnnouncementsCard,
  BookingCard,
  ChatPane,
  HelpCard,
  MESSAGE_TABS,
  MeetingsCard,
  rescheduleSlots,
  type MessageTab,
  TeachersCard,
  ThreadRow,
  threadsFor,
} from './MessagesParts';

/** A conversation with somebody the parent hasn't written to yet: nothing is kept until they send a message. */
function blankThread(c: MessageContact): Thread {
  return { id: c.thread, kind: 'teacher', name: c.name, avatar: c.avatar, role: c.detail, child: c.child, preview: '', previewLong: '', time: '', unread: 0, online: false };
}

/** The conversation state both layouts share: the open thread, the tab, and what's been said in each. */
function useInbox(m: ParentMessagesData, live?: ParentMessagesLive, startTab: MessageTab = 'All') {
  const [tab, setTab] = useState<MessageTab>(startTab);
  const [openId, setOpenId] = useState(m.threads[0]?.id ?? '');
  const [sent, setSent] = useState<Readonly<Record<string, readonly ChatMessage[]>>>({});
  // The conversation being started, under the key its box keeps when the first message gives it an address.
  const [fresh, setFresh] = useState<{ key: string; thread: Thread } | null>(null);
  const started = fresh?.thread.id === openId ? fresh : null;
  const open = m.threads.find((t) => t.id === openId) ?? started?.thread ?? m.threads[0];

  const selectThread = (id: string) => {
    setOpenId(id);
    const target = m.threads.find((t) => t.id === id);
    if (live && target && target.unread > 0) {
      live.onMarkRead(id);
    }
  };

  const chatFor = (t: Thread | undefined): readonly ChatMessage[] => {
    if (!t) return [];
    if (m.messagesByThread && m.messagesByThread[t.id]) {
      return m.messagesByThread[t.id];
    }
    if (t.id === started?.thread.id) return sent[t.id] ?? [];
    const base: readonly ChatMessage[] = t.id === 'sarah' ? m.chat : [{ from: 'teacher', text: t.previewLong.replace(/\.\.\.$/, '.'), time: t.time }];
    return [...base, ...(sent[t.id] ?? [])];
  };

  const send = async (t: Thread, text: string, file?: LocalFile): Promise<boolean> => {
    const went = live ? await live.onSendMessage(t.id, text, file) : t.id;
    if (went === null) return false;
    if (went !== t.id) {
      setFresh((f) => (f?.thread.id === t.id ? { ...f, thread: { ...t, id: went } } : f));
      setOpenId((id) => (id === t.id ? went : id));
    }
    // A conversation on the page shows the message when the server's list comes back.
    if (live && m.threads.some((x) => x.id === went)) return true;
    const time = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    setSent((prev) => ({ ...prev, [went]: [...(prev[went] ?? []), { from: 'me', text, time, file: file && { name: file.name, size: fileSize(file.size ?? 0) } }] }));
    return true;
  };

  const write = (c: MessageContact) => {
    if (m.threads.some((t) => t.id === c.thread)) return selectThread(c.thread);
    setFresh({ key: c.thread, thread: blankThread(c) });
    setOpenId(c.thread);
  };

  const openByName = (name: string) => {
    const t = m.threads.find((x) => x.name === name);
    if (t) return selectThread(t.id);
    const c = m.contacts.find((x) => x.name === name);
    if (c) write(c);
  };

  return { tab, setTab: (t: string) => setTab(t as MessageTab), open, openKey: started?.key ?? open?.id, setOpenId: selectThread, chatFor, send, write, openByName, list: threadsFor(m.threads, tab) };
}

/** Audited Parent–Teacher Messaging & Meeting Booker on the desktop reference. */
export function MessagesDesk({ p, live, tab }: { p: ParentMessagesPortalData; live?: ParentMessagesLive; tab?: MessageTab }) {
  const m = p.messages;
  const inbox = useInbox(m, live, tab);
  const [query, setQuery] = useState('');
  const [childFilter, setChildFilter] = useState<string>('All');
  const [composerOpen, setComposerOpen] = useState(false);
  const [bookTeacher, setBookTeacher] = useState<string | undefined>(undefined);
  const [bookMode, setBookMode] = useState<string | undefined>(undefined);

  const filterChoices = useMemo(() => ['All', ...p.children.map((c) => c.name)], [p.children]);
  const cycleFilter = () => {
    const idx = filterChoices.indexOf(childFilter);
    setChildFilter(filterChoices[(idx + 1) % filterChoices.length]);
  };

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return inbox.list.filter((t) => {
      if (childFilter !== 'All' && !(t.child ?? '').toLowerCase().includes(childFilter.toLowerCase())) {
        return false;
      }
      if (!q) return true;
      return `${t.name} ${t.topic ?? ''} ${t.subject ?? ''} ${t.child ?? ''} ${t.previewLong}`.toLowerCase().includes(q);
    });
  }, [inbox.list, query, childFilter]);

  const handleQuickBook = (teacher: string, mode: 'video' | 'phone') => {
    setBookTeacher(teacher);
    setBookMode(mode);
  };

  return (
    <ParentDesk list={p.children} me={p.me} search="Search messages, teachers, or announcements..." active="Messages">
      <Text style={styles.title} {...PAGE_TITLE}>
        Messages
      </Text>
      <Text style={styles.subtitle}>{"Communicate with your child's teachers, receive school announcements, and book meetings."}</Text>
      <View style={styles.row}>
        <Card style={[styles.inbox, styles.colInbox]}>
          <View style={styles.inboxTabs}>
            <UnderTabs items={MESSAGE_TABS} active={inbox.tab} onChange={inbox.setTab} size={16} style={styles.tabs} />
            <Btn label="New Message" icon="plus" onPress={() => setComposerOpen(true)} height={48} style={styles.newBtn} />
          </View>
          <View style={styles.panes}>
            <View style={styles.listPane}>
              <View style={styles.searchRow}>
                <View style={styles.search}>
                  <Icon name="search" size={19} color={BODY} />
                  <TextInput style={styles.searchInput} value={query} onChangeText={setQuery} placeholder="Search messages..." placeholderTextColor={MUTED} accessibilityLabel="Search messages" />
                </View>
                <Pressable
                  style={[styles.filter, childFilter !== 'All' && styles.filterActive]}
                  onPress={cycleFilter}
                  accessibilityRole="button"
                  accessibilityLabel={`Filter messages by child: ${childFilter}`}>
                  <Icon name="filter" size={20} color={BLUE} />
                </Pressable>
              </View>
              <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
                {shown.map((t) => (
                  <ThreadRow key={t.id} t={t} selected={t.id === inbox.open?.id} onPress={() => inbox.setOpenId(t.id)} />
                ))}
                {m.threads.length === 0 ? <Text style={styles.none}>No conversations yet. Press New Message to write to your child’s teacher.</Text> : null}
              </ScrollView>
            </View>
            {inbox.open ? (
              <ChatPane key={inbox.openKey} t={inbox.open} chat={inbox.chatFor(inbox.open)} onSend={(text, file) => inbox.send(inbox.open, text, file)} onPickFile={live?.onPickFile} onQuickBook={handleQuickBook} />
            ) : null}
          </View>
        </Card>
        <View style={[styles.side, styles.colSide]}>
          <BookingCard b={m.booking} teacherOverride={bookTeacher} modeOverride={bookMode} onBook={live?.onBookMeeting} />
          <MeetingsCard meetings={m.meetings} slots={rescheduleSlots(m.booking)} onReschedule={live?.onRescheduleMeeting} onCancel={live?.onCancelMeeting} />
        </View>
      </View>
      <View style={styles.bottom}>
        <View style={styles.flex}>
          <AnnouncementsCard items={m.announcements} onViewAll={() => inbox.setTab('Announcements')} />
        </View>
        <View style={styles.colTeachers}>
          <TeachersCard
            teachers={m.teachers}
            onMessage={inbox.openByName}
            onBookTeacher={(name) => setBookTeacher(name)}
            onViewAll={() => inbox.setTab('Teachers')}
          />
        </View>
        <View style={styles.colHelp}>
          <HelpCard art={m.helpArt} />
        </View>
      </View>

      <StartMessage
        open={composerOpen}
        contacts={m.contacts}
        onPick={(c) => {
          inbox.write(c);
          setComposerOpen(false);
        }}
        onClose={() => setComposerOpen(false)}
      />
    </ParentDesk>
  );
}

/** The phone reference: tabs, Book a Meeting, the conversations and upcoming meetings; a thread or the booker opens full screen. */
export function MessagesPhone({ p, live, tab }: { p: ParentMessagesPortalData; live?: ParentMessagesLive; tab?: MessageTab }) {
  const m = p.messages;
  const inbox = useInbox(m, live, tab);
  const [view, setView] = useState<'list' | 'chat' | 'book'>('list');
  const [composerOpen, setComposerOpen] = useState(false);
  const [bookTeacher, setBookTeacher] = useState<string | undefined>(undefined);
  const [bookMode, setBookMode] = useState<string | undefined>(undefined);

  if (view === 'chat' && inbox.open) {
    return (
      <View style={styles.phoneRoot}>
        <AboveKeyboard style={styles.phoneChat}>
          <ChatPane
            key={inbox.openKey}
            t={inbox.open}
            chat={inbox.chatFor(inbox.open)}
            onSend={(text, file) => inbox.send(inbox.open, text, file)}
            onPickFile={live?.onPickFile}
            onBack={() => setView('list')}
            onQuickBook={(teacher, mode) => {
              setBookTeacher(teacher);
              setBookMode(mode);
              setView('book');
            }}
          />
        </AboveKeyboard>
      </View>
    );
  }
  if (view === 'book') {
    return (
      <View style={styles.phoneRoot}>
        <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={styles.phoneScroll}>
          <Pressable style={styles.back} onPress={() => setView('list')} accessibilityRole="button" accessibilityLabel="Back to messages">
            <Icon name="arrowLeft" size={22} color={NAVY} />
            <Text style={styles.backText}>Messages</Text>
          </Pressable>
          <View style={styles.phoneBody}>
            <BookingCard b={m.booking} teacherOverride={bookTeacher} modeOverride={bookMode} onBook={live?.onBookMeeting} phone />
            <MeetingsCard meetings={m.meetings} slots={rescheduleSlots(m.booking)} phone onReschedule={live?.onRescheduleMeeting} onCancel={live?.onCancelMeeting} />
          </View>
        </ScrollView>
      </View>
    );
  }
  return (
    <View style={styles.phoneRoot}>
      <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={styles.phoneScroll}>
        <Text style={styles.phoneTitle} accessibilityRole="header">
          Messages
        </Text>
        <UnderTabs items={MESSAGE_TABS} active={inbox.tab} onChange={inbox.setTab} size={16} spread style={styles.phoneTabs} />
        <View style={styles.phoneBody}>
          <Pressable style={styles.bookRow} onPress={() => setView('book')} accessibilityRole="button">
            <View style={styles.bookTile}>
              <Icon name="calendar" size={24} color={WHITE} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.bookRowTitle}>Book a Meeting</Text>
              <Text style={styles.bookRowSub} numberOfLines={2}>
                Schedule a parent–teacher meeting
              </Text>
            </View>
            <Icon name="chevronRight" size={22} color={BLUE} />
          </Pressable>
          <Btn label="New Message" icon="plus" onPress={() => setComposerOpen(true)} height={48} />
          {m.threads.length === 0 ? <Text style={styles.nonePhone}>No conversations yet. Press New Message to write to your child’s teacher.</Text> : null}
          <View style={styles.threads}>
            {inbox.list.map((t) => (
              <ThreadRow
                key={t.id}
                t={t}
                size="phone"
                selected={false}
                onPress={() => {
                  inbox.setOpenId(t.id);
                  setView('chat');
                }}
              />
            ))}
          </View>
          <MeetingsCard meetings={m.meetings} slots={rescheduleSlots(m.booking)} phone onReschedule={live?.onRescheduleMeeting} onCancel={live?.onCancelMeeting} />
        </View>
      </ScrollView>
      <StartMessage
        open={composerOpen}
        contacts={m.contacts}
        onPick={(c) => {
          inbox.write(c);
          setComposerOpen(false);
          setView('chat');
        }}
        onClose={() => setComposerOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  title: PAGE_TITLE_TYPE,
  subtitle: { marginTop: 6, fontSize: 16, color: BODY },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 20, marginTop: 20 },
  colInbox: { flex: 1.8 },
  colSide: { flex: 1.12 },
  inbox: { padding: 0, overflow: 'hidden' },
  inboxTabs: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 20, paddingTop: 6, borderBottomWidth: 1, borderColor: LINE },
  tabs: { flex: 1, borderBottomWidth: 0 },
  newBtn: { paddingHorizontal: 20 },
  panes: { flexDirection: 'row', height: 760 },
  listPane: { width: 350, borderRightWidth: 1, borderColor: LINE },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderBottomWidth: 1, borderColor: LINE },
  search: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  searchInput: { flex: 1, height: 48, paddingVertical: 0, fontSize: 15, color: NAVY },
  filter: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 10, borderWidth: 1, borderColor: LINE },
  filterActive: { borderColor: BLUE, backgroundColor: SELECT },
  none: { padding: 20, fontSize: 15, lineHeight: 22, color: BODY },
  nonePhone: { fontSize: 15, lineHeight: 22, color: BODY },
  side: { gap: 20 },
  bottom: { flexDirection: 'row', alignItems: 'stretch', gap: 20, marginTop: 20 },
  colHelp: { flex: 0.85 },
  colTeachers: { flex: 1.2, minWidth: 0 },
  phoneRoot: { flex: 1, backgroundColor: CANVAS },
  phoneChat: { flex: 1, backgroundColor: WHITE },
  phoneScroll: { paddingBottom: 32 },
  phoneTitle: { ...PAGE_TITLE_TYPE_PHONE, marginTop: 6, paddingHorizontal: PHONE_INSET },
  phoneTabs: { marginTop: 10, marginHorizontal: PHONE_INSET, paddingHorizontal: 14 },
  phoneBody: { gap: 18, paddingHorizontal: PHONE_INSET, paddingTop: 18 },
  bookRow: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: 14, backgroundColor: WHITE, borderWidth: 1, borderColor: LINE },
  bookTile: { width: 50, height: 50, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: BLUE },
  bookRowTitle: { fontSize: 17, fontWeight: '700', color: NAVY },
  bookRowSub: { marginTop: 2, fontSize: 14, color: BODY },
  threads: { marginTop: -6 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: PHONE_INSET, paddingTop: 10 },
  backText: { fontSize: 17, fontWeight: '600', color: NAVY },
});
