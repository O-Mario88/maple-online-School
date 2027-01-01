import { Image, type Picture } from '@/components/picture';
import { router } from 'expo-router';
import { type ComponentRef, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Modal } from '@/components/ui/Modal';
import { Avatar, Btn, Card, CardHead, CountBadge, IconTile, Pill, PlayButton, Wave } from '@/features/portal/PortalParts';
import type { AnnouncementItem, BookingConfig, BookingDay, BookingWeek, ChatMessage, MeetingItem, TeacherSummaryItem, Thread } from '@/features/portal/portalTypes';
import { BLUE, BODY, GREEN, LINE, MUTED, NAVY, RED, SELECT, SOFT, WHITE } from '@/features/portal/tokens';
import { Maple } from '@/constants/maple';
import { Overlay } from '@/constants/palette';
import { fileSize } from '@/lib/format/file-size';
import type { LocalFile } from '@/lib/network/feedback-media';

export const MESSAGE_TABS = ['All', 'Teachers', 'Announcements'] as const;
export type MessageTab = (typeof MESSAGE_TABS)[number];

/** The tab an address opens (/messages?tab=teachers), or All. */
export function messageTabFrom(param: unknown): MessageTab {
  if (typeof param !== 'string') return 'All';
  return MESSAGE_TABS.find((t) => t.toLowerCase() === param.toLowerCase()) ?? 'All';
}

/** The conversations a tab shows: teachers only, school notices only, or everything. */
export function threadsFor(threads: readonly Thread[], tab: MessageTab): readonly Thread[] {
  if (tab === 'Teachers') return threads.filter((t) => t.kind === 'teacher');
  if (tab === 'Announcements') return threads.filter((t) => t.kind !== 'teacher');
  return threads;
}

/** A conversation's picture: the teacher's photo with a presence dot, or an icon for school channels. */
function ThreadFace({ t, size }: { t: Thread; size: number }) {
  if (t.avatar) return <Avatar source={t.avatar} name={t.name} size={size} badge={t.online ? 'online' : 'none'} />;
  return (
    <View style={[styles.channel, { width: size, height: size, borderRadius: size * 0.3 }]}>
      <Icon name={t.kind === 'announcements' ? 'megaphone' : 'people'} size={size * 0.48} color={BLUE} />
    </View>
  );
}

/** One conversation in the list: who, what about, the latest line and unread marks. */
export function ThreadRow({ t, selected, onPress, size = 'desk' }: { t: Thread; selected: boolean; onPress: () => void; size?: 'desk' | 'phone' }) {
  const phone = size === 'phone';
  return (
    <Pressable
      style={({ hovered }) => [styles.thread, phone && styles.threadPhone, selected && styles.threadOn, hovered && !selected && styles.hover]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}>
      <ThreadFace t={t} size={phone ? 58 : 54} />
      <View style={styles.threadBody}>
        <View style={styles.threadTop}>
          <Text style={[styles.threadName, phone && styles.threadNamePhone]} numberOfLines={1}>
            {t.name}
          </Text>
          <Text style={styles.threadTime}>{t.time}</Text>
        </View>
        {t.subject ? (
          <Text style={[styles.threadMeta, phone && styles.threadMetaPhone]} numberOfLines={2}>
            {[t.subject, t.child].filter(Boolean).join('  •  ')}
          </Text>
        ) : null}
        <View style={styles.threadTop}>
          <Text style={[styles.threadPreview, phone && styles.threadPreviewPhone]} numberOfLines={1}>
            {phone ? t.preview : t.previewLong}
          </Text>
          {t.unread > 1 ? <CountBadge count={t.unread} size={phone ? 26 : 22} /> : t.unread === 1 ? <View style={styles.unreadDot} /> : null}
        </View>
      </View>
    </Pressable>
  );
}

/**
 * A bubble in the conversation: the teacher's on the left, the parent's on the right. In a child's conversation
 * from a teacher's page the child's (and another parent's) sit on the left too, under their name.
 */
function Bubble({ m, onOpenFile }: { m: ChatMessage; onOpenFile: (f: NonNullable<ChatMessage['file']>) => void }) {
  const [playing, setPlaying] = useState(false);
  const mine = m.from === 'me';
  return (
    <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}>
      {m.by ? <Text style={styles.bubbleBy}>{m.by}</Text> : null}
      {m.voice ? (
        <View style={styles.voice}>
          <PlayButton playing={playing} onPress={() => setPlaying((p) => !p)} size={40} label="voice note" />
          <Wave played={playing ? 0.45 : 1} bars={22} height={24} />
          <Text style={styles.voiceTime}>{m.voice}</Text>
        </View>
      ) : null}
      <Text style={styles.bubbleText}>{m.text}</Text>
      {m.file ? (
        <Pressable style={styles.file} onPress={() => onOpenFile(m.file!)} accessibilityRole="button">
          <View style={styles.pdf}>
            <Icon name="doc" size={20} color={WHITE} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.fileName} numberOfLines={1}>
              {m.file.name}
            </Text>
            <Text style={styles.fileSize}>{m.file.size}</Text>
          </View>
        </Pressable>
      ) : null}
      <View style={styles.bubbleFoot}>
        <Text style={styles.bubbleTime}>{m.time}</Text>
        {mine ? <Icon name="doneAll" size={14} color={BLUE} /> : null}
      </View>
    </View>
  );
}

/** What the design's sample attaches. */
const SAMPLE_FILE: LocalFile = { uri: '', name: 'Parent_Note_Attachment.pdf', type: 'application/pdf', size: 240_000 };

/** The open conversation: header with call buttons, the messages and a box to reply. */
export function ChatPane({
  t,
  chat,
  onSend,
  onPickFile,
  onBack,
  onQuickBook,
}: {
  t: Thread;
  chat: readonly ChatMessage[];
  /** Whether the message went. */
  onSend: (text: string, file?: LocalFile) => Promise<boolean>;
  /** Asks for a file from the device; the design's sample attaches a named one. */
  onPickFile?: () => Promise<LocalFile | null>;
  onBack?: () => void;
  onQuickBook?: (teacher: string, mode: 'video' | 'phone') => void;
}) {
  const [draft, setDraft] = useState('');
  const [attached, setAttached] = useState<LocalFile | null>(null);
  const [sending, setSending] = useState(false);
  const [previewFile, setPreviewFile] = useState<{ name: string; size: string } | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);

  const send = async () => {
    // A file sent with nothing written goes under its own name.
    const text = draft.trim() || (attached?.name ?? '');
    if (!text || sending) return;
    setSending(true);
    const went = await onSend(text, attached ?? undefined);
    setSending(false);
    if (!went) return;
    // Anything typed or chosen while it was going stays for the next message.
    setDraft((now) => (now === draft ? '' : now));
    setAttached((now) => (now === attached ? null : now));
  };

  const toggleAttach = async () => {
    if (attached) {
      setAttached(null);
      return;
    }
    const picked = onPickFile ? await onPickFile() : SAMPLE_FILE;
    if (picked) setAttached(picked);
  };

  const openFile = (f: NonNullable<ChatMessage['file']>) => {
    if (f.url) void Linking.openURL(f.url);
    else setPreviewFile(f);
  };

  return (
    <View style={styles.chat}>
      <View style={styles.chatHead}>
        {onBack ? (
          <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back to messages" hitSlop={10}>
            <Icon name="arrowLeft" size={24} color={NAVY} />
          </Pressable>
        ) : null}
        <ThreadFace t={t} size={onBack ? 50 : 64} />
        <View style={styles.flex}>
          <Text style={styles.chatName} numberOfLines={1}>
            {t.name}
          </Text>
          {t.role || t.subject ? (
            <Text style={styles.chatMeta} numberOfLines={1}>
              {t.role ?? (t.subject === 'Class Teacher' ? t.subject : `${t.subject} Teacher`)}
            </Text>
          ) : null}
          {t.child ? (
            <View style={styles.online}>
              <View style={[styles.onlineDot, !t.online && styles.offlineDot]} />
              <Text style={[styles.chatMeta, styles.flex]} numberOfLines={1}>{t.child.includes('(') ? `${t.child.split(' ')[0]}  •  ${t.child.replace(/^.*\(|\)$/g, '')}` : t.child}</Text>
            </View>
          ) : null}
        </View>
        {t.kind === 'teacher' ? (
          <View style={styles.callGroup}>
            <Pressable
              style={styles.callBtn}
              onPress={() => (onQuickBook ? onQuickBook(t.name, 'video') : setDetailsOpen(true))}
              accessibilityRole="button"
              accessibilityLabel={`Video call ${t.name}`}>
              <Icon name="video" size={22} color={BLUE} />
            </Pressable>
            <Pressable
              style={styles.callBtn}
              onPress={() => (onQuickBook ? onQuickBook(t.name, 'phone') : setDetailsOpen(true))}
              accessibilityRole="button"
              accessibilityLabel={`Phone ${t.name}`}>
              <Icon name="phone" size={22} color={BLUE} />
            </Pressable>
          </View>
        ) : null}
        {onBack ? null : (
          <Pressable style={styles.moreBtn} onPress={() => setDetailsOpen(true)} accessibilityRole="button" accessibilityLabel="Conversation options">
            <Icon name="grid" size={18} color={BLUE} />
          </Pressable>
        )}
      </View>
      <ScrollView keyboardShouldPersistTaps="handled"
        ref={scroller}
        style={styles.flex}
        contentContainerStyle={styles.chatBody}
        onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: false })}>
        {chat.map((m, i) => (
          <Bubble key={m.id ? `m-${m.id}` : `${m.time}-${i}`} m={m} onOpenFile={openFile} />
        ))}
      </ScrollView>
      {attached ? (
        <View style={styles.attachedBar}>
          <Icon name="doc" size={16} color={BLUE} />
          <Text style={styles.attachedText} numberOfLines={1}>{attached.size ? `Attached: ${attached.name} (${fileSize(attached.size)})` : `Attached: ${attached.name}`}</Text>
          <Pressable onPress={() => setAttached(null)} accessibilityRole="button" accessibilityLabel="Remove attachment">
            <Text style={styles.attachedRemove}>Remove</Text>
          </Pressable>
        </View>
      ) : null}
      <View style={styles.compose}>
        <Pressable onPress={() => void toggleAttach()} accessibilityRole="button" accessibilityLabel="Attach a file" hitSlop={8}>
          <Icon name="paperclip" size={24} color={attached ? BLUE : BODY} />
        </Pressable>
        <View style={styles.input}>
          <TextInput
            style={styles.inputText}
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={() => void send()}
            placeholder="Type a message..."
            placeholderTextColor={MUTED}
            accessibilityLabel={`Message ${t.name}`}
          />
          <Icon name="smile" size={24} color={BODY} />
        </View>
        <Pressable style={styles.send} onPress={() => void send()} disabled={sending} accessibilityRole="button" accessibilityLabel="Send message">
          <Icon name="send" size={22} color={WHITE} />
        </Pressable>
      </View>

      <Modal visible={previewFile !== null} transparent animationType="fade" onRequestClose={() => setPreviewFile(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{previewFile?.name}</Text>
            <Text style={styles.modalSub}>{`Shared by ${t.name} • ${previewFile?.size ?? ''}. Verified school attachment.`}</Text>
            <Btn label="Close" onPress={() => setPreviewFile(null)} height={44} />
          </View>
        </View>
      </Modal>

      <Modal visible={detailsOpen} transparent animationType="fade" onRequestClose={() => setDetailsOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t.name}</Text>
            <Text style={styles.modalSub}>{[t.topic, t.subject, t.child, t.online ? 'Available during school hours' : 'School channel'].filter(Boolean).join(' • ')}</Text>
            <Text style={styles.modalSub}>All messages on Maple are school-audited for learner safety and kept in your family record.</Text>
            <Btn label="Close" onPress={() => setDetailsOpen(false)} height={44} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const NEXT_WEEK_DAYS = [
  { dow: 'Mon', date: '3 Nov', slots: ['10:00 AM', '2:00 PM'] },
  { dow: 'Tue', date: '4 Nov', slots: ['11:00 AM', '3:00 PM'] },
  { dow: 'Wed', date: '5 Nov', slots: ['10:00 AM', '1:00 PM'] },
  { dow: 'Thu', date: '6 Nov', slots: ['2:00 PM', '4:00 PM'] },
  { dow: 'Fri', date: '7 Nov', slots: ['10:00 AM', '11:00 AM'] },
] as const;

const RESCHEDULE_SLOTS = [
  'Wed, 29 Oct 2026 • 1:00 PM',
  'Thu, 30 Oct 2026 • 11:00 AM',
  'Fri, 31 Oct 2026 • 2:00 PM',
] as const;

const SAMPLE_YEAR = 2026;
const NO_TEACHER = 'Your child’s teachers appear here once they or your child start a conversation.';

/** The weeks a parent may ask for a meeting in. */
const weeksOf = (b: BookingConfig): readonly BookingWeek[] =>
  b.weeks ?? [{ range: b.range, days: b.days }, { range: 'Nov 3 – Nov 7, 2026', days: NEXT_WEEK_DAYS }];

const slotKey = (d: BookingDay, time: string) => `${d.dow}, ${d.date} ${d.year ?? SAMPLE_YEAR} • ${time}`;

/** One time on each of the first days, to move a meeting to. */
export const rescheduleSlots = (b: BookingConfig): readonly string[] =>
  b.weeks ? b.days.slice(-RESCHEDULE_SLOTS.length).map((d) => slotKey(d, d.slots[0])) : RESCHEDULE_SLOTS;

/** Book a Meeting: meeting type, a week of free slots, how to meet, and the button. */
export function BookingCard({
  b,
  teacherOverride,
  modeOverride,
  onBook,
  bare = false,
  phone = false,
}: {
  b: BookingConfig;
  teacherOverride?: string;
  modeOverride?: string;
  onBook?: (input: { teacher: string; meeting_type: string; mode: string; when: string }) => void;
  bare?: boolean;
  phone?: boolean;
}) {
  const [type, setType] = useState(0);
  const [weekIdx, setWeekIdx] = useState(0);
  const [slot, setSlot] = useState(() => (b.days[1] ? slotKey(b.days[1], b.days[1].slots[0]) : ''));
  const [localMode, setLocalMode] = useState<string | null>(null);
  const [confirmedNote, setConfirmedNote] = useState<string | null>(null);

  const teacher = teacherOverride || b.teacher;
  const mode = localMode ?? modeOverride ?? b.modes[0]?.key ?? 'video';
  const weeks = weeksOf(b);
  const { days, range } = weeks[weekIdx];

  const shiftWeek = (delta: number) => {
    const next = Math.max(0, Math.min(weeks.length - 1, weekIdx + delta));
    setWeekIdx(next);
    const first = weeks[next].days[0];
    if (first && first.slots[0]) {
      setSlot(slotKey(first, first.slots[0]));
    }
  };

  const book = () => {
    const mType = b.types[type] ?? b.types[0];
    if (onBook) {
      onBook({ teacher, meeting_type: mType, mode, when: slot });
    } else {
      setConfirmedNote(`Booked ${mType} with ${teacher} (${slot})`);
    }
  };

  const body = (
    <>
      <View style={styles.bookHead}>
        <View style={styles.bookIcon}>
          <Icon name="calendar" size={26} color={WHITE} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.bookTitle}>Book a Meeting</Text>
          <Text style={styles.bookSub}>{`Schedule a parent–teacher meeting${teacher ? `${phone ? ' ' : '\n'}with ${teacher}` : ''}`}</Text>
        </View>
      </View>
      <Text style={styles.label}>Select Meeting Type</Text>
      <Pressable style={styles.select} onPress={() => setType((type + 1) % b.types.length)} accessibilityRole="button" accessibilityLabel={`Meeting type: ${b.types[type]}. Tap to change`}>
        <Text style={styles.selectText}>{b.types[type]}</Text>
        <Icon name="chevronDown" size={18} color={NAVY} />
      </Pressable>
      <View style={[styles.slotHead, phone && styles.slotHeadPhone]}>
        <Text style={[styles.label, phone ? styles.slotLabelPhone : styles.flex]}>Available Time Slots (EAT)</Text>
        <Pressable onPress={() => shiftWeek(-1)} accessibilityRole="button" accessibilityLabel="Previous week" hitSlop={8}>
          <Icon name="chevronLeft" size={18} color={weekIdx === 0 ? MUTED : BLUE} />
        </Pressable>
        <Text style={styles.range}>{range}</Text>
        <Pressable onPress={() => shiftWeek(1)} accessibilityRole="button" accessibilityLabel="Next week" hitSlop={8}>
          <Icon name="chevronRight" size={18} color={weekIdx === weeks.length - 1 ? MUTED : BLUE} />
        </Pressable>
      </View>
      <View style={styles.days}>
        {days.map((d) => (
          <View key={d.dow} style={styles.day}>
            <Text style={styles.dow}>{d.dow}</Text>
            <Text style={styles.date}>{d.date}</Text>
            {d.slots.map((s) => {
              const key = slotKey(d, s);
              const on = key === slot;
              return (
                <Pressable key={s} style={[styles.slot, phone && styles.slotPhone, on && styles.slotOn]} onPress={() => setSlot(key)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${d.dow} ${d.date}, ${s}`}>
                  <Text style={[styles.slotText, phone && styles.slotTextPhone, on && styles.slotTextOn]} numberOfLines={phone ? 2 : 1}>
                    {phone ? s.replace(' ', '\n') : s}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
      <Text style={styles.label}>Meeting Mode</Text>
      <View style={styles.modes}>
        {b.modes.map((m) => {
          const on = m.key === mode;
          return (
            <Pressable key={m.key} style={[styles.mode, phone && styles.modePhone, on && styles.modeOn]} onPress={() => setLocalMode(m.key)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={m.label.replace('\n', ' ')}>
              <View style={[styles.modeIcon, on && styles.modeIconOn]}>
                <Icon name={m.icon} size={24} color={on ? BLUE : BODY} />
              </View>
              <Text style={[styles.modeText, phone && styles.modeTextPhone, on && styles.modeTextOn]}>{m.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {confirmedNote ? <Text style={styles.confirmNote}>{confirmedNote}</Text> : null}
      {teacher ? null : <Text style={styles.confirmNote}>{NO_TEACHER}</Text>}
      <Btn label="Book Meeting" onPress={book} disabled={!teacher} hint={teacher ? undefined : NO_TEACHER} height={54} textStyle={styles.bookBtnText} />
    </>
  );
  return bare ? <View style={styles.bookBare}>{body}</View> : <Card style={styles.bookCard}>{body}</Card>;
}

/** A meeting the teacher hasn't agreed to yet. */
const isRequest = (m: MeetingItem) => m.status === 'Requested';

/** Upcoming Meetings: who, when, its status and how to join. */
export function MeetingsCard({
  meetings,
  slots = RESCHEDULE_SLOTS,
  phone = false,
  onReschedule,
  onCancel,
}: {
  meetings: readonly MeetingItem[];
  /** The times a meeting can move to. */
  slots?: readonly string[];
  phone?: boolean;
  onReschedule?: (id: number, when: string) => void;
  onCancel?: (id: number) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const [editing, setEditing] = useState<MeetingItem | null>(null);
  const [joining, setJoining] = useState<MeetingItem | null>(null);
  const visible = showAll ? meetings : meetings.slice(0, 2);

  return (
    <Card style={[styles.gapCard, phone && styles.cardPhone]}>
      <CardHead title="Upcoming Meetings" size={phone ? 18 : 20} link={meetings.length > 2 ? (showAll ? 'Show Less' : 'View All') : undefined} onLink={() => setShowAll((v) => !v)} />
      {visible.map((m) => (
        <View key={m.id ? `mt-${m.id}` : m.when} style={[styles.meeting, phone && styles.meetingPhone]}>
          <View style={styles.meetingTop}>
            <Avatar source={m.avatar} name={m.teacher} size={phone ? 50 : 72} badge={isRequest(m) ? 'none' : 'check'} />
            <View style={styles.flex}>
              <Text style={[styles.meetingName, phone && styles.meetingNamePhone]} numberOfLines={phone ? 2 : undefined}>
                {m.teacher}
                {phone ? <Text style={styles.meetingSubject}>{` – ${m.subject}`}</Text> : null}
              </Text>
              {phone ? null : <Text style={styles.meetingMeta}>{`${m.subject}  •  ${m.child}`}</Text>}
              <View style={styles.meetingWhen}>
                <Icon name="calendar" size={16} color={BLUE} />
                <Text style={[styles.meetingMeta, styles.flex, phone && styles.meetingWhenPhone]} numberOfLines={2}>
                  {m.when}
                </Text>
              </View>
            </View>
            {phone ? null : <Pill label={m.status} tone={isRequest(m) ? 'orange' : 'green'} size={14} style={styles.confirmed} />}
          </View>
          {phone ? <Pill label={m.status} tone={isRequest(m) ? 'orange' : 'green'} size={13} style={styles.confirmedPhone} /> : null}
          <View style={styles.meetingBtns}>
            <Btn label="Reschedule" kind="outline" onPress={() => setEditing(m)} style={[styles.flex, phone && styles.meetingBtnPhone]} textStyle={phone ? styles.meetingBtnText : undefined} height={46} />
            <Btn label="Join Meeting" icon="video" onPress={() => setJoining(m)} style={[styles.flex, phone && styles.meetingBtnPhone]} textStyle={phone ? styles.meetingBtnText : undefined} height={46} />
          </View>
        </View>
      ))}

      <Modal visible={editing !== null} transparent animationType="fade" onRequestClose={() => setEditing(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{`Reschedule with ${editing?.teacher ?? ''}`}</Text>
            <Text style={styles.modalSub}>Pick a new available time slot or cancel this booking.</Text>
            {slots.map((slot) => (
              <Pressable
                key={slot}
                style={styles.slotChoice}
                onPress={() => {
                  if (editing?.id && onReschedule) onReschedule(editing.id, slot);
                  setEditing(null);
                }}
                accessibilityRole="button">
                <Text style={styles.slotChoiceText}>{slot}</Text>
              </Pressable>
            ))}
            {editing?.id && onCancel ? (
              <Pressable
                style={styles.dangerBtn}
                onPress={() => {
                  onCancel(editing.id!);
                  setEditing(null);
                }}
                accessibilityRole="button">
                <Text style={styles.dangerBtnText}>Cancel Meeting</Text>
              </Pressable>
            ) : null}
            <Btn label="Close" kind="outline" onPress={() => setEditing(null)} height={44} />
          </View>
        </View>
      </Modal>

      <Modal visible={joining !== null} transparent animationType="fade" onRequestClose={() => setJoining(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{`Meeting with ${joining?.teacher ?? ''}`}</Text>
            <Text style={styles.modalSub}>{joining && isRequest(joining) ? `${joining.when}. ${joining.teacher} hasn’t agreed to this time yet. They answer in your messages.` : `${joining?.when ?? ''} • ${joining?.subject ?? ''}. The secure Maple meeting room opens 10 minutes before the scheduled start.`}</Text>
            <Btn label="Got it" onPress={() => setJoining(null)} height={44} />
          </View>
        </View>
      </Modal>
    </Card>
  );
}

/** School Announcements as a card of notices. */
export function AnnouncementsCard({ items, onViewAll }: { items: readonly AnnouncementItem[]; onViewAll?: () => void }) {
  const [reading, setReading] = useState<AnnouncementItem | null>(null);
  return (
    <Card style={styles.gapCard}>
      <CardHead title="School Announcements" link={onViewAll ? 'View All' : undefined} onLink={onViewAll} icon={<IconTile icon="megaphone" tone="purple" size={44} />} />
      {items.map((a, i) => (
        <Pressable key={a.id ? `ann-${a.id}` : a.title} style={[styles.notice, i > 0 && styles.noticeLine]} onPress={() => setReading(a)} accessibilityRole="button" accessibilityLabel={`${a.title}, ${a.date}`}>
          <IconTile icon={a.icon} tone={a.tone} size={52} />
          <View style={styles.flex}>
            <View style={styles.threadTop}>
              <Text style={styles.noticeTitle} numberOfLines={3}>
                {a.title}
              </Text>
              <Text style={styles.noticeDate}>{a.date}</Text>
            </View>
            <Text style={styles.noticeBody}>{a.body}</Text>
          </View>
          <Icon name="chevronRight" size={20} color={BLUE} />
        </Pressable>
      ))}
      <Modal visible={reading !== null} transparent animationType="fade" onRequestClose={() => setReading(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{reading?.title}</Text>
            <Text style={styles.noticeDate}>{reading?.date}</Text>
            <Text style={styles.modalSub}>{reading?.body}</Text>
            <Btn label="Close" onPress={() => setReading(null)} height={44} />
          </View>
        </View>
      </Modal>
    </Card>
  );
}

/** Teachers: each of the children's teachers with Message and Book buttons. */
export function TeachersCard({
  teachers,
  onMessage,
  onBookTeacher,
  onViewAll,
}: {
  teachers: readonly TeacherSummaryItem[];
  onMessage: (name: string) => void;
  onBookTeacher?: (name: string) => void;
  onViewAll?: () => void;
}) {
  return (
    <Card style={styles.gapCard}>
      <CardHead
        title="Teachers"
        subtitle="Message or book a meeting with your child's teachers."
        link={onViewAll ? 'View All' : undefined}
        onLink={onViewAll}
        icon={<IconTile icon="person" tone="blue" size={44} />}
      />
      {teachers.map((t, i) => (
        <View key={t.name} style={[styles.teacher, i > 0 && styles.noticeLine]}>
          <Avatar source={t.avatar} name={t.name} size={50} badge="online" />
          <View style={styles.flex}>
            <Text style={styles.noticeTitle} numberOfLines={1}>
              {t.name}
            </Text>
            <Text style={styles.noticeBody} numberOfLines={2}>
              {t.detail}
            </Text>
          </View>
          <Btn label="Message" kind="outline" onPress={() => onMessage(t.name)} height={38} style={styles.smallBtn} textStyle={styles.smallBtnText} />
          <Btn label="Book" icon="clock" kind="outline" onPress={() => (onBookTeacher ? onBookTeacher(t.name) : onMessage(t.name))} height={38} style={styles.smallBtn} textStyle={styles.smallBtnText} />
        </View>
      ))}
    </Card>
  );
}

/** "Need to speak with a teacher?" with the reference's illustration. */
export function HelpCard({ art }: { art: Picture }) {
  return (
    <Card style={styles.help}>
      <Image source={art} style={styles.helpArt} contentFit="cover" accessibilityLabel="A parent and child talking to a teacher online" />
      <Text style={styles.helpTitle}>Need to speak with a teacher?</Text>
      <Text style={styles.helpBody}>Book a meeting during their office hours. All communication is secure and school-audited for a safe learning environment.</Text>
      <Btn label="Learn More" onPress={() => router.push('/help')} style={styles.helpBtn} height={50} />
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  hover: { backgroundColor: SOFT },
  gapCard: { gap: 18 },
  channel: { alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.blueSelected },
  thread: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, paddingHorizontal: 16, paddingVertical: 16, borderBottomWidth: 1, borderColor: LINE },
  threadPhone: { paddingHorizontal: 0, paddingVertical: 14 },
  threadOn: { backgroundColor: SELECT },
  threadBody: { flex: 1, minWidth: 0, gap: 4 },
  threadTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  threadName: { flex: 1, minWidth: 0, fontSize: 16, fontWeight: '700', color: NAVY },
  threadNamePhone: { fontSize: 16.5 },
  threadTime: { fontSize: 13.5, color: BODY },
  threadMeta: { fontSize: 14, color: Maple.blue },
  threadMetaPhone: { fontSize: 14.5 },
  threadPreview: { flex: 1, minWidth: 0, fontSize: 13.5, color: BODY },
  threadPreviewPhone: { fontSize: 14.5 },
  unreadDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: RED, marginRight: 4 },
  chat: { flex: 1, minWidth: 0 },
  chatHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 16, borderBottomWidth: 1, borderColor: LINE },
  chatName: { fontSize: 18, fontWeight: '700', color: NAVY },
  chatMeta: { fontSize: 13, color: Maple.blue },
  online: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  onlineDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: GREEN },
  offlineDot: { backgroundColor: MUTED },
  callGroup: { flexDirection: 'row', borderRadius: 12, borderWidth: 1, borderColor: LINE },
  callBtn: { width: 46, height: 48, alignItems: 'center', justifyContent: 'center' },
  moreBtn: { width: 50, height: 50, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: LINE },
  chatBody: { gap: 14, padding: 20 },
  bubble: { maxWidth: '86%', gap: 10, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 10, borderRadius: 16 },
  bubbleTheirs: { alignSelf: 'flex-start', backgroundColor: Maple.blueSoft, borderTopLeftRadius: 4 },
  bubbleMine: { alignSelf: 'flex-end', backgroundColor: Maple.blueSelected, borderTopRightRadius: 4 },
  bubbleBy: { fontSize: 12, fontWeight: '700', color: BLUE, marginBottom: 2 },
  bubbleText: { fontSize: 15, lineHeight: 22, color: Maple.body },
  bubbleFoot: { flexDirection: 'row', alignSelf: 'flex-end', alignItems: 'center', gap: 6 },
  // BODY, not MUTED: the muted grey is too faint on the message bubbles' tints (WCAG contrast).
  bubbleTime: { fontSize: 12, color: BODY },
  voice: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  voiceTime: { fontSize: 14, color: BODY },
  file: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 12, backgroundColor: WHITE },
  pdf: { width: 40, height: 44, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.error },
  fileName: { fontSize: 14.5, fontWeight: '700', color: NAVY },
  fileSize: { fontSize: 13, color: BODY },
  attachedBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, paddingVertical: 8, backgroundColor: SELECT, borderTopWidth: 1, borderColor: LINE },
  attachedText: { flex: 1, fontSize: 13, fontWeight: '600', color: NAVY },
  attachedRemove: { fontSize: 13, fontWeight: '700', color: RED },
  compose: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, paddingVertical: 14, borderTopWidth: 1, borderColor: LINE },
  input: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, height: 54, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  inputText: { flex: 1, height: 54, paddingVertical: 0, fontSize: 15, color: NAVY },
  send: { width: 54, height: 54, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: BLUE },
  bookCard: { gap: 16 },
  bookBare: { gap: 16 },
  bookHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  bookIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: BLUE },
  bookTitle: { fontSize: 22, fontWeight: '800', color: NAVY, letterSpacing: -0.3 },
  bookSub: { marginTop: 4, fontSize: 15, lineHeight: 21, color: BODY },
  label: { fontSize: 15, fontWeight: '600', color: NAVY },
  select: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 52, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  selectText: { fontSize: 15.5, color: NAVY },
  slotHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  slotHeadPhone: { flexWrap: 'wrap', rowGap: 6 },
  slotLabelPhone: { width: '100%' },
  range: { fontSize: 13.5, color: BODY },
  days: { flexDirection: 'row', gap: 6 },
  day: { flex: 1, minWidth: 0, alignItems: 'stretch', gap: 8, paddingHorizontal: 5, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: LINE },
  dow: { textAlign: 'center', fontSize: 15, fontWeight: '700', color: NAVY },
  date: { textAlign: 'center', marginTop: -6, marginBottom: 4, fontSize: 13.5, color: BODY },
  slot: { alignItems: 'center', justifyContent: 'center', height: 40, borderRadius: 8, backgroundColor: Maple.blueSoft },
  slotOn: { backgroundColor: BLUE },
  slotText: { fontSize: 13.5, fontWeight: '500', color: Maple.blueHover },
  slotTextOn: { color: WHITE, fontWeight: '700' },
  slotPhone: { height: 48 },
  slotTextPhone: { fontSize: 13, lineHeight: 16, textAlign: 'center' },
  modes: { flexDirection: 'row', gap: 10 },
  mode: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8, height: 74, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  modeOn: { borderColor: BLUE, borderWidth: 1.5, backgroundColor: Maple.blueSoft },
  modeIcon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  modeIconOn: { backgroundColor: Maple.blueSelected },
  modeText: { flex: 1, minWidth: 0, fontSize: 13.5, color: BODY },
  modeTextOn: { color: Maple.blueHover, fontWeight: '600' },
  modePhone: { flexDirection: 'column', justifyContent: 'center', gap: 4, height: 96, paddingHorizontal: 6 },
  modeTextPhone: { flex: 0, textAlign: 'center', fontSize: 13 },
  confirmNote: { fontSize: 13.5, fontWeight: '600', color: GREEN },
  bookBtnText: { fontSize: 17 },
  meeting: { gap: 14, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: LINE },
  meetingTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  meetingName: { fontSize: 16.5, fontWeight: '700', color: NAVY },
  meetingSubject: { fontSize: 14.5, fontWeight: '400', color: BODY },
  meetingMeta: { fontSize: 14.5, color: Maple.blue },
  meetingWhen: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  confirmed: { paddingHorizontal: 14, paddingVertical: 8 },
  meetingBtns: { flexDirection: 'row', gap: 12 },
  cardPhone: { padding: 16 },
  meetingPhone: { padding: 12 },
  meetingNamePhone: { fontSize: 15, marginRight: 92 },
  meetingWhenPhone: { fontSize: 13.5 },
  confirmedPhone: { position: 'absolute', top: 12, right: 12 },
  meetingBtnPhone: { paddingHorizontal: 8 },
  meetingBtnText: { fontSize: 14.5 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingTop: 14 },
  noticeLine: { borderTopWidth: 1, borderColor: LINE },
  noticeTitle: { flex: 1, minWidth: 0, fontSize: 15.5, fontWeight: '600', color: NAVY },
  noticeDate: { fontSize: 13, color: MUTED },
  noticeBody: { marginTop: 3, fontSize: 14, lineHeight: 20, color: BODY },
  teacher: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingTop: 12 },
  smallBtn: { paddingHorizontal: 11, borderRadius: 9, gap: 6 },
  smallBtnText: { fontSize: 13.5 },
  help: { gap: 12, padding: 16 },
  helpArt: { width: '100%', aspectRatio: 305 / 92, borderRadius: 12 },
  helpTitle: { fontSize: 21, fontWeight: '800', color: NAVY, marginTop: 6 },
  helpBody: { fontSize: 15.5, lineHeight: 23, color: BODY },
  helpBtn: { alignSelf: 'flex-start', paddingHorizontal: 34, marginTop: 6 },
  modalBackdrop: { flex: 1, backgroundColor: Overlay.blackA45, alignItems: 'center', justifyContent: 'center', padding: 20 },
  modalCard: { width: '100%', maxWidth: 420, borderRadius: 16, backgroundColor: WHITE, padding: 20, gap: 12, borderWidth: 1, borderColor: LINE },
  modalTitle: { fontSize: 18, fontWeight: '800', color: NAVY },
  modalSub: { fontSize: 14.5, lineHeight: 21, color: BODY },
  slotChoice: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: LINE, backgroundColor: SOFT },
  slotChoiceText: { fontSize: 14.5, fontWeight: '600', color: NAVY },
  dangerBtn: { height: 44, borderRadius: 10, borderWidth: 1, borderColor: RED, alignItems: 'center', justifyContent: 'center', backgroundColor: WHITE },
  dangerBtnText: { fontSize: 14.5, fontWeight: '700', color: RED },
});
