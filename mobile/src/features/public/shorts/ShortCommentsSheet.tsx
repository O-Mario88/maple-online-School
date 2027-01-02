/**
 * A short's comments (Edwin, 18 Dec 2026: "Add the view counts, ratings and comments"). Anyone reads them;
 * someone signed in adds one, held to squad chat's safety check here and again by the API. Only a first name
 * and an initial are shown, since learners are children.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Sheet, SheetButton } from '@/components/ui/Sheet';
import { Maple } from '@/constants/maple';
import { api } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/auth-context';
import { formatCount } from '@/lib/shorts';
import { MAX_MESSAGE, MODERATION_HELP, moderate } from '@/lib/squad';

import { Brand } from '../palette';
import { signInFirst, useShortComments } from './engagement';

const LIST_HEIGHT = 320;

interface Props {
  id: string;
  title: string;
  visible: boolean;
  onClose: () => void;
  /** Called once a comment is posted, so the rail's count goes up. */
  onPosted: () => void;
  /** Closes the full-screen view before signing in. */
  leave?: () => void;
}

export function ShortCommentsSheet({ id, title, visible, onClose, onPosted, leave }: Props) {
  const { status } = useAuth();
  const queryClient = useQueryClient();
  const comments = useShortComments(id, visible);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const post = async () => {
    const check = moderate(text);
    if (!check.ok) {
      setProblem(MODERATION_HELP[check.reason]);
      return;
    }
    const { error } = await api
      .POST('/api/v1/shorts/{id}/comments/', { params: { path: { id } }, body: { body: check.text } })
      .catch(() => ({ error: { detail: 'Could not post. Check your connection and try again.' } }));
    if (error) {
      setProblem((error as { detail?: string }).detail ?? 'Could not post. Please try again.');
      return;
    }
    setText('');
    setProblem(null);
    onPosted();
    void queryClient.invalidateQueries({ queryKey: ['shorts', id, 'comments'] });
  };

  const count = comments.data?.count;
  return (
    <Sheet visible={visible} title={count == null ? 'Comments' : `${formatCount(count)} comments`} onClose={onClose}>
      <Text style={styles.about} numberOfLines={1}>
        {title}
      </Text>
      <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={styles.list} contentContainerStyle={styles.listInner}>
        {comments.isPending ? <Text style={styles.muted}>Loading comments…</Text> : null}
        {comments.isError ? <Text style={styles.muted}>The comments didn’t load. Close this and try again.</Text> : null}
        {comments.data && comments.data.comments.length === 0 ? <Text style={styles.muted}>No comments here yet. Be the first.</Text> : null}
        {comments.data?.comments.map((c) => (
          <View key={c.id} style={styles.comment}>
            <Text style={styles.author}>{c.author}</Text>
            <Text style={styles.body}>{c.body}</Text>
          </View>
        ))}
      </ScrollView>
      {status === 'signedIn' ? (
        <>
          <TextInput
            style={styles.input}
            value={text}
            onChangeText={(v) => {
              setText(v);
              setProblem(null);
            }}
            multiline
            maxLength={MAX_MESSAGE}
            placeholder="Add a comment"
            placeholderTextColor={Maple.faint}
            accessibilityLabel="Your comment"
          />
          {problem ? (
            <Text style={styles.error} accessibilityLiveRegion="polite">
              {problem}
            </Text>
          ) : null}
          <SheetButton primary label="Post comment" onPress={post} />
        </>
      ) : (
        <SheetButton
          primary
          label="Sign in to comment"
          onPress={() => {
            onClose();
            signInFirst(leave);
          }}
        />
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  about: { fontSize: 13, color: Maple.muted },
  list: { maxHeight: LIST_HEIGHT },
  listInner: { gap: 12 },
  comment: { gap: 2 },
  author: { fontSize: 13, fontWeight: '700', color: Brand.ink },
  body: { fontSize: 14, lineHeight: 20, color: Brand.body },
  muted: { fontSize: 14, color: Maple.muted },
  input: { minHeight: 72, borderWidth: 1, borderColor: Maple.blueLine, borderRadius: 10, padding: 10, fontSize: 14, color: Brand.ink, textAlignVertical: 'top' },
  error: { fontSize: 13, color: Maple.errorText },
});
