/**
 * Study collections (Edwin's audit, 23 Dec 2026, section 7): named groups of books the learner makes for a goal, such
 * as UCE revision. Every box here is small and centred (Edwin, 25 Dec 2026), never a side panel.
 */
import { type ReactNode, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Modal } from '@/components/ui/Modal';
import { ControlHeight, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { PickMenu } from '@/features/command/users-growth/PickMenu';
import type { ShelfBook } from '@/lib/library/hub';

export interface StudyCollection {
  id: number;
  name: string;
  items: readonly string[];
}

/** What the page needs to show and change the learner's collections; the route backs it with the Go API. */
export interface CollectionsApi {
  list: readonly StudyCollection[];
  make: (name: string) => Promise<unknown>;
  rename: (id: number, name: string) => Promise<unknown>;
  remove: (id: number) => Promise<unknown>;
  setCollected: (id: number, item: string, collected: boolean) => Promise<unknown>;
}

/** The longest name the API takes. */
const NAME_MAX = 60;
const BOX_WIDTH = 420;

const books = (n: number) => `${n} ${n === 1 ? 'book' : 'books'}`;
const reason = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Please try again.');

function Box({ title, testID, onClose, children }: { title: string; testID: string; onClose: () => void; children: ReactNode }) {
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.page}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close this box" />
        <View style={styles.box} accessibilityViewIsModal testID={testID}>
          <View style={styles.boxHead}>
            <Text style={styles.boxTitle} role="heading">
              {title}
            </Text>
            <Pressable style={styles.close} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
              <Icon name="close" size={20} color={Maple.navy} />
            </Pressable>
          </View>
          {children}
        </View>
      </View>
    </Modal>
  );
}

function Action({ label, onPress, primary = false, busy = false }: { label: string; onPress: () => void; primary?: boolean; busy?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={busy} style={[styles.action, primary && styles.actionPrimary]} accessibilityRole="button" accessibilityState={{ disabled: busy }}>
      <Text style={[styles.actionText, primary && styles.actionTextPrimary]}>{label}</Text>
    </Pressable>
  );
}

/** Names a new collection, or renames one; a name the API refuses keeps the box open with its reason. */
function NameBox({ start, onSubmit, onClose }: { start?: string; onSubmit: (name: string) => Promise<unknown>; onClose: () => void }) {
  const [name, setName] = useState(start ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Give the collection a name.');
      return;
    }
    setBusy(true);
    try {
      await onSubmit(trimmed);
      onClose();
    } catch (e) {
      setError(reason(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Box title={start ? 'Rename collection' : 'New collection'} testID="collection-name-box" onClose={onClose}>
      <View style={styles.boxBody}>
        <TextInput
          value={name}
          onChangeText={(v) => {
            setName(v);
            setError('');
          }}
          onSubmitEditing={submit}
          maxLength={NAME_MAX}
          autoFocus
          placeholder="For example, UCE revision"
          placeholderTextColor={Maple.faint}
          accessibilityLabel="Collection name"
          style={styles.input}
        />
        {error ? (
          <Text style={styles.error} accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}
      </View>
      <View style={styles.boxFoot}>
        <Action label="Cancel" onPress={onClose} />
        <Action label={start ? 'Save name' : 'Create'} onPress={submit} primary busy={busy} />
      </View>
    </Box>
  );
}

function DeleteBox({ c, onDelete, onClose }: { c: StudyCollection; onDelete: () => Promise<unknown>; onClose: () => void }) {
  const [error, setError] = useState('');
  const confirm = async () => {
    try {
      await onDelete();
      onClose();
    } catch (e) {
      setError(reason(e));
    }
  };
  return (
    <Box title={`Delete ${c.name}?`} testID="collection-delete-box" onClose={onClose}>
      <View style={styles.boxBody}>
        <Text style={styles.body}>The books stay in the library.</Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
      <View style={styles.boxFoot}>
        <Action label="Cancel" onPress={onClose} />
        <Action label="Delete collection" onPress={confirm} primary />
      </View>
    </Box>
  );
}

type Editing = { kind: 'make' } | { kind: 'rename'; c: StudyCollection } | { kind: 'delete'; c: StudyCollection } | null;

interface StudyCollectionsProps {
  api: CollectionsApi;
  /** The collection Explore books is showing, if any. */
  open?: number;
  onOpen: (id: number) => void;
}

/** The learner's collections as a list in the library's left column, with Create collection; each opens its books. */
export function StudyCollections({ api, open, onOpen }: StudyCollectionsProps) {
  const [editing, setEditing] = useState<Editing>(null);
  const close = () => setEditing(null);
  return (
    <View style={styles.section}>
      <Text style={styles.title} role="heading">
        Study collections
      </Text>
      {api.list.length === 0 ? <Text style={styles.note}>Group books for a goal, such as UCE revision.</Text> : null}
      {api.list.map((c) => (
        <View key={c.id} style={[styles.item, open === c.id && styles.itemOpen]}>
          <Pressable onPress={() => onOpen(c.id)} style={styles.itemMain} accessibilityRole="button" accessibilityLabel={`Open ${c.name}`} accessibilityState={{ selected: open === c.id }}>
            <Icon name="library" size={16} color={open === c.id ? Maple.navy : Maple.blue} />
            <View style={styles.itemText}>
              <Text style={[styles.itemName, open === c.id && styles.itemNameOpen]} numberOfLines={1}>
                {c.name}
              </Text>
              <Text style={styles.meta}>{books(c.items.length)}</Text>
            </View>
          </Pressable>
          <PickMenu
            label={`Change ${c.name}`}
            picks={[
              { key: 'rename', label: 'Rename' },
              { key: 'delete', label: 'Delete' },
            ]}
            onPick={(k) => setEditing(k === 'rename' ? { kind: 'rename', c } : { kind: 'delete', c })}>
            <View style={styles.more}>
              <Icon name="more" size={16} color={Maple.navy} />
            </View>
          </PickMenu>
        </View>
      ))}
      <Pressable onPress={() => setEditing({ kind: 'make' })} style={styles.create} accessibilityRole="button" accessibilityLabel="Create collection">
        <Icon name="plus" size={14} color={Maple.blue} />
        <Text style={styles.createText}>Create collection</Text>
      </Pressable>
      {editing?.kind === 'make' ? <NameBox onSubmit={api.make} onClose={close} /> : null}
      {editing?.kind === 'rename' ? <NameBox start={editing.c.name} onSubmit={(name) => api.rename(editing.c.id, name)} onClose={close} /> : null}
      {editing?.kind === 'delete' ? <DeleteBox c={editing.c} onDelete={() => api.remove(editing.c.id)} onClose={close} /> : null}
    </View>
  );
}

function Check({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable style={styles.check} onPress={onPress} accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked: on }}>
      <View style={[styles.tick, on && styles.tickOn]}>{on ? <Icon name="check" size={12} color={Maple.white} /> : null}</View>
      <Text style={styles.checkText} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

interface SaveToBoxProps {
  book: ShelfBook;
  api: CollectionsApi;
  onSave?: (b: ShelfBook) => void;
  onClose: () => void;
}

/** Where a book is kept: My Books and each of the learner's collections, each ticked on or off at once. */
export function SaveToBox({ book, api, onSave, onClose }: SaveToBoxProps) {
  const [error, setError] = useState('');
  const toggle = (c: StudyCollection) => {
    setError('');
    api.setCollected(c.id, book.id, !c.items.includes(book.id)).catch((e: unknown) => setError(reason(e)));
  };
  return (
    <Box title={`Save ${book.title}`} testID="save-to-box" onClose={onClose}>
      <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={styles.scroll} contentContainerStyle={styles.boxBody}>
        {onSave ? <Check label="My Books" on={book.saved === true} onPress={() => onSave(book)} /> : null}
        {api.list.map((c) => (
          <Check key={c.id} label={c.name} on={c.items.includes(book.id)} onPress={() => toggle(c)} />
        ))}
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </ScrollView>
      <View style={styles.boxFoot}>
        <Action label="Done" onPress={onClose} primary />
      </View>
    </Box>
  );
}

const styles = StyleSheet.create({
  section: { gap: 2 },
  title: { ...TypeScale.label, marginBottom: 4, paddingHorizontal: Space.xs, fontWeight: '700', color: Maple.navy },
  note: { ...TypeScale.meta, paddingHorizontal: Space.xs, color: Maple.secondary },
  create: { minHeight: ControlHeight.compact, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: Space.xs },
  createText: { ...TypeScale.meta, fontWeight: '600', color: Maple.blue },
  item: { flexDirection: 'row', alignItems: 'center', borderRadius: Radii.control },
  itemOpen: { backgroundColor: Maple.blueSelected },
  itemMain: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingHorizontal: Space.xs },
  itemText: { flex: 1, minWidth: 0 },
  itemName: { ...TypeScale.bodySecondary, color: Maple.body },
  itemNameOpen: { fontWeight: '700', color: Maple.navy },
  meta: { ...TypeScale.meta, fontSize: 12, color: Maple.secondary },
  more: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  page: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Space.md, backgroundColor: Maple.overlay },
  box: { width: '100%', maxWidth: BOX_WIDTH, maxHeight: '80%', borderRadius: Radii.card, overflow: 'hidden', backgroundColor: Maple.surface },
  boxHead: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingLeft: Space.md, paddingRight: Space.sm, paddingVertical: Space.sm, borderBottomWidth: 1, borderBottomColor: Maple.border },
  boxTitle: { ...TypeScale.sectionTitle, flex: 1, color: Maple.navy },
  close: { width: ControlHeight.touch, height: ControlHeight.touch, borderRadius: Radii.control, alignItems: 'center', justifyContent: 'center' },
  scroll: { flexGrow: 0, flexShrink: 1 },
  boxBody: { gap: Space.xs, padding: Space.md },
  boxFoot: { flexDirection: 'row', justifyContent: 'flex-end', gap: Space.xs, paddingHorizontal: Space.md, paddingVertical: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
  body: { ...TypeScale.body, color: Maple.body },
  input: { ...TypeScale.body, height: ControlHeight.touch, paddingHorizontal: Space.sm, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, color: Maple.navy },
  error: { ...TypeScale.meta, color: Maple.error },
  action: { minHeight: ControlHeight.touch, justifyContent: 'center', paddingHorizontal: Space.md, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border },
  actionPrimary: { borderColor: Maple.navy, backgroundColor: Maple.navy },
  actionText: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  actionTextPrimary: { color: Maple.white },
  check: { minHeight: ControlHeight.touch, flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  tick: { width: 18, height: 18, alignItems: 'center', justifyContent: 'center', borderRadius: 4, borderWidth: 1.5, borderColor: Maple.faint },
  tickOn: { borderColor: Maple.blue, backgroundColor: Maple.blue },
  checkText: { ...TypeScale.body, flex: 1, color: Maple.navy },
});
