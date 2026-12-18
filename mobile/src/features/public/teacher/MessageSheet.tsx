import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Sheet, SheetButton } from '@/components/ui/Sheet';
import { api } from '@/lib/api/client';
import { useAuth, useMe } from '@/lib/auth/auth-context';
import { MAX_MESSAGE, MODERATION_HELP, moderate } from '@/lib/squad';
import { toast } from '@/lib/toast';

import { Brand } from '../palette';
import { Maple } from '@/constants/maple';

type Child = { id: number; name: string };
type PageError = { code?: string; detail?: string; children?: Child[] };

/**
 * Write to a teacher from their storefront. Visitors sign in first; messages pass the same safety check as squad
 * chat, here and again on the server. In the real app (live) the message joins the writer's conversation with the
 * teacher, which every parent linked to the learner reads too; a parent of several children picks which one it is
 * about. The design build only shows the sheet.
 */
export function MessageSheet({
  teacher,
  handle,
  live,
  visible,
  onClose,
}: {
  teacher: string;
  handle: string;
  live: boolean;
  visible: boolean;
  onClose: () => void;
}) {
  const { status } = useAuth();
  const me = useMe();
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [children, setChildren] = useState<Child[]>([]);
  const [child, setChild] = useState<number | null>(null);

  const close = () => {
    setText('');
    setProblem(null);
    setChildren([]);
    setChild(null);
    onClose();
  };
  const sent = () => {
    close();
    const learner = me.data?.role === 'student';
    toast(`Message sent to ${teacher}. ${learner ? "We'll tell you when they reply." : "You'll find the reply in Messages."}`);
  };
  const send = async () => {
    const check = moderate(text);
    if (!check.ok) {
      setProblem(MODERATION_HELP[check.reason]);
      return;
    }
    if (!live) {
      sent();
      return;
    }
    const body = child == null ? { body: check.text } : { body: check.text, student: child };
    const { error } = await api.POST('/api/v1/storefronts/{handle}/messages/', { params: { path: { handle } }, body }).catch(() => ({
      error: { detail: 'Could not send. Check your connection and try again.' } as PageError,
    }));
    if (!error) {
      sent();
      return;
    }
    const e = error as PageError;
    if (e.code === 'which_child' && e.children?.length) setChildren(e.children);
    setProblem(e.detail ?? 'Could not send. Please try again.');
  };

  if (status !== 'signedIn') {
    return (
      <Sheet visible={visible} title={`Message ${teacher}`} onClose={close}>
        <Text style={styles.body}>Sign in or create a free account to message teachers. Every conversation stays on Maple, where it is kept safe.</Text>
        <SheetButton
          primary
          label="Sign in to message"
          onPress={() => {
            close();
            router.push('/sign-in');
          }}
        />
        <SheetButton
          label="Create a free account"
          onPress={() => {
            close();
            router.push('/sign-up');
          }}
        />
      </Sheet>
    );
  }

  return (
    <Sheet visible={visible} title={`Message ${teacher}`} onClose={close}>
      <TextInput
        style={styles.input}
        value={text}
        onChangeText={(v) => {
          setText(v);
          setProblem(null);
        }}
        multiline
        maxLength={MAX_MESSAGE}
        placeholder="Ask about lessons, times or your goals"
        placeholderTextColor={Maple.faint}
        accessibilityLabel={`Message to ${teacher}`}
      />
      {children.length > 0 ? (
        <View style={styles.children} accessibilityRole="radiogroup" accessibilityLabel="Which child">
          {children.map((c) => (
            <Pressable
              key={c.id}
              style={[styles.child, child === c.id && styles.childOn]}
              onPress={() => {
                setChild(c.id);
                setProblem(null);
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: child === c.id }}>
              <Text style={[styles.childText, child === c.id && styles.childTextOn]}>{c.name}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {problem ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {problem}
        </Text>
      ) : null}
      <SheetButton primary label="Send message" onPress={send} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { fontSize: 13.5, lineHeight: 20, color: Brand.body },
  input: { minHeight: 110, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: Maple.blueLine, fontSize: 14, color: Brand.ink, textAlignVertical: 'top' },
  error: { fontSize: 12.5, color: Maple.errorText },
  children: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  child: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: Maple.blueLine },
  childOn: { backgroundColor: Brand.ink, borderColor: Brand.ink },
  childText: { fontSize: 13, fontWeight: '600', color: Brand.ink },
  childTextOn: { color: Maple.white },
});
