import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { PageScroll } from '@/components/shell/PageScroll';
import { Button, EmptyState, ErrorText, Field, Loading, Tap, Type, useStandardPage } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Panel } from '@/features/learner/home/DashboardKit';
import { useMe } from '@/lib/auth/auth-context';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { PAGE_MAX_WIDTH } from '@/lib/layout';
import {
  type MessageCategory,
  useContacts,
  useRecipients,
  useStartThread,
} from '@/lib/messages/queries';
import { CATEGORY_OPTIONS } from '@/lib/messages/view';

function humanize(value: string): string {
  const words = value.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Start a conversation about a learner.
 * Parents choose their child and a teacher/leader; staff pick any enrolled learner (or arrive with ?student=).
 */
export default function NewConversationScreen() {
  const params = useLocalSearchParams<{ student?: string; name?: string }>();
  const me = useMe();
  const page = useStandardPage();
  const children = me.data?.children ?? [];
  const isStaff = me.data?.memberships.some((m) => m.status === 'active' && m.role !== 'student') ?? false;
  const isParent = !isStaff && children.length > 0 && !params.student;

  const recipients = useRecipients(isStaff && !params.student);
  const [pickedStudent, setPickedStudent] = useState<number | null>(null);
  const paramStudent = Number(params.student) || null;
  const student =
    pickedStudent ??
    paramStudent ??
    (isParent ? (children[0]?.user_id ?? null) : (recipients.data?.[0]?.id ?? null));

  const contacts = useContacts(isParent ? student : null);
  const [pickedStaff, setPickedStaff] = useState<number | null>(null);
  const chosenStaff = isParent ? (pickedStaff ?? contacts.data?.[0]?.id ?? null) : null;

  const [category, setCategory] = useState<MessageCategory>('academic');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const start = useStartThread();

  const ready = student !== null && subject.trim() !== '' && body.trim() !== '' && (!isParent || chosenStaff !== null);

  async function send() {
    if (!ready || student === null) return;
    const sent = await start.submit({
      student,
      staff: chosenStaff ?? undefined,
      subject: subject.trim(),
      category,
      body: body.trim(),
    });
    if (sent.status === 'done') router.replace({ pathname: '/messages/[id]', params: { id: String(sent.value.id) } });
  }

  return (
    <PageScroll style={styles.scroll} contentContainerStyle={[styles.container, page.box]}>
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Text style={[page.title, styles.title]} {...PAGE_TITLE}>
            New Conversation
          </Text>
          <Type role="meta">
            {isParent
              ? 'Write to one of your child’s teachers or the school’s leaders.'
              : params.name
                ? `Write to ${params.name}’s family.`
                : 'Choose a learner to message their family.'}
          </Type>
        </View>
        <Button label="Back to Messages" icon="chevronLeft" variant="secondary" compact onPress={() => router.replace('/messages')} />
      </View>

      <Panel style={styles.card}>
        {isStaff && !paramStudent ? (
          recipients.isPending ? (
            <Loading label="Loading learners" />
          ) : recipients.isError ? (
            <ErrorText message={recipients.error.message} />
          ) : recipients.data.length === 0 ? (
            <EmptyState
              icon="people"
              title="No learners available"
              body="Enrol learners in your active classes to start family conversations."
            />
          ) : (
            <View style={styles.fieldGroup}>
              <Type role="label">Learner & Family</Type>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                {recipients.data.map((r) => {
                  const on = student === r.id;
                  return (
                    <Tap
                      key={r.id}
                      selected={on}
                      onPress={() => setPickedStudent(r.id)}
                      style={[styles.chip, on && styles.chipOn]}>
                      <Text style={[TypeScale.label, { color: on ? Maple.blue : Maple.navy }]}>{r.name}</Text>
                      {r.class_name ? (
                        <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.muted }]}>{r.class_name}</Text>
                      ) : null}
                    </Tap>
                  );
                })}
              </ScrollView>
            </View>
          )
        ) : null}

        {isParent && children.length > 1 ? (
          <View style={styles.fieldGroup}>
            <Type role="label">Your child</Type>
            <View style={styles.wrapRow}>
              {children.map((c) => {
                const on = student === c.user_id;
                return (
                  <Tap
                    key={c.user_id}
                    label={c.full_name}
                    selected={on}
                    onPress={() => {
                      setPickedStudent(c.user_id);
                      setPickedStaff(null);
                    }}
                    style={[styles.chip, on && styles.chipOn]}>
                    <Text style={[TypeScale.label, { color: on ? Maple.blue : Maple.navy }]}>{c.full_name}</Text>
                  </Tap>
                );
              })}
            </View>
          </View>
        ) : null}

        {isParent ? (
          <View style={styles.fieldGroup}>
            <Type role="label">Write to</Type>
            {contacts.isPending ? (
              <Loading label="Loading teachers" />
            ) : contacts.isError ? (
              <ErrorText message={contacts.error.message} />
            ) : contacts.data.length === 0 ? (
              <Type role="meta">Your child has no teachers to write to yet.</Type>
            ) : (
              <View style={styles.wrapRow}>
                {contacts.data.map((c) => {
                  const on = chosenStaff === c.id;
                  return (
                    <Tap
                      key={c.id}
                      label={c.name}
                      selected={on}
                      onPress={() => setPickedStaff(c.id)}
                      style={[styles.chip, on && styles.chipOn]}>
                      <Text style={[TypeScale.label, { color: on ? Maple.blue : Maple.navy }]}>
                        {c.name} · {humanize(c.role)}
                      </Text>
                    </Tap>
                  );
                })}
              </View>
            )}
          </View>
        ) : null}

        <View style={styles.fieldGroup}>
          <Type role="label">Folder / Topic</Type>
          <View style={styles.wrapRow}>
            {CATEGORY_OPTIONS.map((c) => {
              const on = category === c.key;
              return (
                <Tap
                  key={c.key}
                  label={c.label}
                  selected={on}
                  onPress={() => setCategory(c.key)}
                  style={[styles.chip, on && styles.chipOn]}>
                  <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.body }]}>{c.label}</Text>
                </Tap>
              );
            })}
          </View>
        </View>

        <Field label="Subject" value={subject} onChangeText={setSubject} maxLength={200} placeholder="e.g. Missed days this week" />
        <Field label="Message" value={body} onChangeText={setBody} multiline maxLength={4000} placeholder="Write your message…" />
        <ErrorText message={start.error?.message} />
        <View style={styles.actions}>
          <Button label="Send Message" busyLabel="Sending…" icon="send" busy={start.busy} disabled={!ready} onPress={() => void send()} />
        </View>
      </Panel>
    </PageScroll>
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
  title: { color: Maple.navy },
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  headerLeft: { flex: 1, minWidth: 220, gap: 2 },
  card: { padding: Space.md, gap: Space.md },
  fieldGroup: { gap: Space.xs },
  chipRow: { gap: Space.xs },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  chip: {
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    gap: 2,
  },
  chipOn: {
    backgroundColor: Maple.blueSelected,
    borderColor: Maple.blueLine,
  },
  actions: { alignSelf: 'flex-start' },
});
