/**
 * "My Notes" beside a book Maple holds: the learner's own notes, each with its page and time, written on
 * the page being read, changed in place and deleted after a check. A tap on a note turns to its page.
 * A note can start from words selected on a page, quoted. Only the learner sees their notes; they are kept
 * with their Maple account.
 */
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Field, IconButton, Tap } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { Radius, Type } from '@/constants/theme';
import { type LibraryNote, NoteChanged, useBookNotes, useNoteActions } from '@/lib/library/notes';

import { noteStamp } from './reader-notes';

/** The API keeps a note to 2,000 characters. */
const MAX_NOTE = 2000;

interface Draft {
  /** The note being changed, or null for a new one. */
  id: string | null;
  page: number;
  text: string;
  /** What the note said when it was opened, so a change made on another device isn't lost. */
  was: string;
}

interface LiveNotesProps {
  item: string;
  /** The page being read: a new note goes on it. */
  page: number;
  onGo: (page: number) => void;
  /** Words selected on a page to start a note from: it opens on their page with them quoted. */
  seed?: { page: number; quote: string; seq: number } | null;
}

export function LiveNotes({ item, page, onGo, seed = null }: LiveNotesProps) {
  const notes = useBookNotes(item);
  const { add, edit, remove } = useNoteActions(item);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  // A new seed starts a note, once: adjusted while rendering, as React advises, rather than in an effect.
  const [seeded, setSeeded] = useState(0);
  if (seed && seed.seq !== seeded) {
    setSeeded(seed.seq);
    setFailure(null);
    setDraft({ id: null, page: seed.page, text: `\u201c${seed.quote}\u201d\n`, was: '' });
  }

  const startAdd = () => {
    setFailure(null);
    setDraft({ id: null, page, text: '', was: '' });
  };
  const startEdit = (n: LibraryNote) => {
    setFailure(null);
    setDraft({ id: n.id, page: n.page, text: n.body, was: n.body });
  };
  const save = async () => {
    if (!draft) return;
    const body = draft.text.trim();
    try {
      if (draft.id) await edit.mutateAsync({ id: draft.id, body, was: draft.was });
      else await add.mutateAsync({ page: draft.page, body });
      setDraft(null);
      setFailure(null);
    } catch (e) {
      if (e instanceof NoteChanged) setDraft({ ...draft, was: e.current });
      setFailure(e instanceof Error ? e.message : 'Could not save your note.');
    }
  };
  const confirmDelete = async (id: string) => {
    try {
      await remove.mutateAsync(id);
      setConfirming(null);
    } catch (e) {
      setFailure(e instanceof Error ? e.message : 'Could not delete your note.');
    }
  };

  const list = notes.data ?? [];
  return (
    <View style={styles.panel}>
      <View style={styles.head}>
        <View style={styles.headText}>
          <Text style={[Type.heading, styles.title]} accessibilityRole="header">
            My Notes
          </Text>
          <Text style={[Type.caption, styles.muted]}>Your personal notes for this book</Text>
        </View>
        {draft ? null : <Button label="Add Note" icon="plus" variant="secondary" compact onPress={startAdd} />}
      </View>

      {draft ? (
        <View style={styles.form}>
          <Field label={`Note on page ${draft.page}`} value={draft.text} onChangeText={(text) => setDraft({ ...draft, text })} multiline maxLength={MAX_NOTE} autoFocus />
          {failure ? <Text style={[Type.small, styles.error]}>{failure}</Text> : null}
          <View style={styles.formActions}>
            <Button label="Cancel" variant="tertiary" compact onPress={() => setDraft(null)} />
            <Button label="Save note" compact onPress={save} disabled={!draft.text.trim()} busyLabel="Saving…" />
          </View>
        </View>
      ) : null}

      {notes.isPending ? (
        <ActivityIndicator color={Maple.blue} accessibilityLabel="Loading your notes" />
      ) : notes.error ? (
        <View style={styles.state}>
          <Text style={[Type.small, styles.error]}>{notes.error.message}</Text>
          <Button label="Try again" variant="secondary" compact onPress={() => void notes.refetch()} />
        </View>
      ) : list.length === 0 && !draft ? (
        <Empty />
      ) : (
        list.map((n) =>
          confirming === n.id ? (
            <View key={n.id} style={[styles.card, styles.confirm]}>
              <Text style={[Type.small, styles.body]}>Delete this note? It can’t be brought back.</Text>
              {failure ? <Text style={[Type.small, styles.error]}>{failure}</Text> : null}
              <View style={styles.formActions}>
                <Button label="Keep" variant="tertiary" compact onPress={() => setConfirming(null)} />
                <Button label="Delete" variant="danger" compact onPress={() => confirmDelete(n.id)} busyLabel="Deleting…" />
              </View>
            </View>
          ) : (
            <NoteCard key={n.id} note={n} current={n.page === page} onGo={onGo} onEdit={() => startEdit(n)} onDelete={() => setConfirming(n.id)} />
          ),
        )
      )}

      <View style={styles.foot}>
        <Icon name="shield" size={18} color={Maple.successText} />
        <View style={styles.headText}>
          <Text style={[Type.caption, styles.footTitle]}>Saved securely</Text>
          <Text style={[Type.caption, styles.muted]}>Only you see your notes. They are kept with your Maple account, on every device you sign in on.</Text>
        </View>
      </View>
    </View>
  );
}

interface NoteCardProps {
  note: LibraryNote;
  current: boolean;
  onGo: (page: number) => void;
  onEdit: () => void;
  onDelete: () => void;
}

function NoteCard({ note, current, onGo, onEdit, onDelete }: NoteCardProps) {
  return (
    <View style={[styles.card, current && styles.cardOn]}>
      <Tap style={styles.cardText} onPress={() => onGo(note.page)} label={`Go to page ${note.page}`} hoverStyle={styles.hover}>
        <Text style={[Type.caption, styles.stamp]}>{noteStamp(note)}</Text>
        <Text style={[Type.small, styles.body]}>{note.body}</Text>
      </Tap>
      <View style={styles.cardActions}>
        <IconButton icon="edit" label={`Edit note on page ${note.page}`} onPress={onEdit} />
        <IconButton icon="trash" label={`Delete note on page ${note.page}`} onPress={onDelete} />
      </View>
    </View>
  );
}

function Empty() {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyArt}>
        <Icon name="notes" size={30} color={Maple.blue} />
      </View>
      <Text style={[Type.bodyStrong, styles.title]}>No notes yet</Text>
      <Text style={[Type.small, styles.muted, styles.center]}>Take notes on any page and bookmark the pages you want to come back to.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headText: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: Maple.navy },
  muted: { color: Maple.secondary },
  body: { color: Maple.body },
  error: { color: Maple.errorText },
  center: { textAlign: 'center' },
  form: { gap: 8 },
  formActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  state: { alignItems: 'flex-start', gap: 8 },
  card: { flexDirection: 'row', alignItems: 'flex-start', gap: 4, padding: 10, borderRadius: Radius.md, borderWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Maple.surface },
  cardOn: { borderColor: Maple.blueLine, backgroundColor: Maple.blueSoft },
  confirm: { flexDirection: 'column', alignItems: 'stretch', gap: 8 },
  cardText: { flex: 1, minWidth: 0, gap: 4, padding: 4, borderRadius: Radius.sm },
  cardActions: { flexDirection: 'row' },
  hover: { backgroundColor: Maple.blueSelected },
  stamp: { color: Maple.blueText },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 20, paddingHorizontal: 8 },
  emptyArt: { width: 64, height: 64, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.blueSelected },
  foot: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 10, borderRadius: Radius.md, backgroundColor: Maple.successSoft },
  footTitle: { color: Maple.successText },
});
