import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { OpensInSight } from '@/components/shell/OpensInSight';
import { Badge } from '@/components/ui';
import { Choice, Choices, FORM, FormCard, FormLabel, FormMessage, FormRow, Input, OutlineButton, PrimaryButton } from '@/features/shared/DesignForm';
import { useTopicOutcomes } from '@/features/teacher/activities/activities-api';
import { useMe } from '@/lib/auth/auth-context';
import { starterType, taskPlacement, taskTitle, type ContentTask } from '@/lib/curriculum/content';
import { useAnswerTask } from '@/lib/curriculum/content-queries';
import { parseLessonTime } from '@/lib/lessons/lessons';
import { type BookPart, needsParts, partsInput, partsProblem } from '@/lib/library/book-parts';
import { checkNewLink, type LibraryChoice, type LibraryItem, toldApart } from '@/lib/library/library';
import { useAddItem, useLibrary, useReviewQueue, useReviseItem, useShareWithClass, useUploadThumbnail } from '@/lib/library/queries';
import { currentReview, type Destination, emptyPlacement, mySubmissions, needsPlacement, type Placement, placementInput, placementLine, placementOf, placementProblem, reviewBadge, reviewLine, saveAction, savedMessage, waitsForReview } from '@/lib/library/review';
import { type ChosenThumbnail, validateThumbnail } from '@/lib/library/thumbnail';
import { useClasses } from '@/lib/school/queries';

import { BookPartsFields } from './BookPartsFields';
import { ContentRequests } from './ContentRequests';
import { LibraryReview } from './LibraryReview';
import { PlacementFields } from './PlacementFields';
import { ThumbnailUploadField } from './ThumbnailUploadField';

const TYPES: readonly { value: string; label: string }[] = [
  { value: 'notes', label: 'Notes' },
  { value: 'video', label: 'Video' },
  { value: 'mock_exam', label: 'Past paper' },
  { value: 'textbook', label: 'Textbook' },
  { value: 'worksheet', label: 'Worksheet' },
];
// A teacher's guide carries the answers, so it is offered only for a guide chapter Maple asked for (N6a).
const GUIDE_TYPE = { value: 'teacher_guide', label: 'Teacher guide' };
const MAX_SHARE_CHOICES = 8;

type Where = Destination;

function whereOf(item: LibraryItem): Where {
  if (item.visibility_scope === 'institution' && item.owner_institution) return { scope: 'institution', school: item.owner_institution };
  return item.visibility_scope === 'global' ? { scope: 'global' } : { scope: 'private' };
}

interface AddItemProps {
  choices: LibraryChoice[];
  admin: boolean;
  /** An item of the author's to revise, or null to add one. */
  editing: LibraryItem | null;
  /** A content request the new item answers (7b): it goes to every Maple learner, placed where the request says. */
  task: ContentTask | null;
  /** Closes the form, with what to tell the author once their item was sent. */
  onDone: (sent?: string) => void;
}

/**
 * Staff add an item by link, to a school library, their own shelf, or Maple's, or revise one returned to them. An item
 * beyond its author is placed on the curriculum first (§44, docs/curriculum-cbc.md 6c). Started from a content request,
 * it is placed as asked and saving sends it for the request.
 */
function AddItem({ choices, admin, editing, task, onDone }: AddItemProps) {
  const add = useAddItem();
  const answer = useAnswerTask();
  const revise = useReviseItem();
  const uploadThumb = useUploadThumbnail();
  const [title, setTitle] = useState(editing?.title ?? '');
  const [link, setLink] = useState(editing?.external_url ?? '');
  const [type, setType] = useState(editing?.content_type ?? (task ? starterType(task.kind, task.book) : 'notes'));
  const [thumbnail, setThumbnail] = useState<ChosenThumbnail | null>(null);
  const [where, setWhere] = useState<Where>(editing ? whereOf(editing) : task ? { scope: 'global' } : choices[0] ? { scope: 'institution', school: choices[0].id } : { scope: 'private' });
  const [placement, setPlacement] = useState<Placement>(editing ? placementOf(editing) : task ? taskPlacement(task) : emptyPlacement());
  const [parts, setParts] = useState<BookPart[]>(editing?.parts ?? []);
  const [companion, setCompanion] = useState<string | null>(editing?.companion_book ?? null);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const placing = needsPlacement(where.scope);
  const confirming = needsParts(where.scope, type);
  const outcomes = useTopicOutcomes(placing && !placement.supplementary && placement.topic !== null ? [placement.topic] : []);
  const fileOnly = editing !== null && !editing.external_url;
  const busy = add.busy || revise.busy || answer.isPending || uploadThumb.isPending;
  // Which of the author's schools review what they add, so the button says so before they save.
  const reviewed = useReviewQueue(true).data?.reviewed_libraries ?? [];

  const save = async () => {
    const linkProblem = fileOnly ? (title.trim() ? null : 'Give the item a title.') : checkNewLink(title, link);
    const thumbProblem = thumbnail
      ? validateThumbnail(type, {
          sizeBytes: thumbnail.sizeBytes,
          width: thumbnail.width,
          height: thumbnail.height,
        })
      : null;
    const message = linkProblem ?? thumbProblem ?? placementProblem(placement, where.scope, outcomes.outcomes.length > 0) ?? partsProblem(where.scope, type, parts);
    setProblem(message);
    setSaved(null);
    if (message) return;
    const audience = where.scope === 'institution' ? { visibility_scope: 'institution' as const, owner_institution: where.school } : { visibility_scope: where.scope };
    const body = { title: title.trim(), content_type: type, ...(fileOnly ? {} : { external_url: link.trim() }), ...audience, ...(placing ? placementInput(placement) : {}), ...partsInput(where.scope, type, parts, companion) };
    const done = editing ? await revise.submit({ id: editing.id, body }) : await add.submit(body);
    if (done.status !== 'done') return;
    let finalItem = done.value;
    if (thumbnail) {
      try {
        finalItem = await uploadThumb.mutateAsync({ id: done.value.id, blob: thumbnail.blob, name: thumbnail.name });
      } catch (e) {
        setProblem(e instanceof Error ? e.message : 'Item saved, but the thumbnail could not be uploaded.');
        return;
      }
    }
    if (task) {
      const sent = await answer.mutateAsync({ id: task.id, item: finalItem.id }).then(
        () => true,
        () => false,
      );
      if (sent) onDone(savedMessage(finalItem));
      return;
    }
    if (editing) {
      onDone(savedMessage(finalItem));
      return;
    }
    setSaved(savedMessage(finalItem));
    setTitle('');
    setLink('');
    setThumbnail(null);
    setPlacement(emptyPlacement());
    setParts([]);
    setCompanion(null);
  };

  const action = saveAction(where, { editing: editing !== null, admin, reviewed, book: confirming });
  return (
    <FormCard title={editing ? `Revise “${editing.title}”` : task ? `Add for “${taskTitle(task)}”` : 'Add to the Library'}>
      {task ? <Text style={styles.muted}>For {task.class.name} {task.subject.name}, placed as Maple asked and seen by every Maple learner once it passes academic review. Saving sends it for the request.</Text> : null}
      <FormRow>
        <Input label="Title" value={title} onChangeText={setTitle} maxLength={500} placeholder="e.g. UNEB Biology 2024 Paper 1" />
      </FormRow>
      {fileOnly ? null : (
        <FormRow>
          <Input label="Web address" value={link} onChangeText={setLink} autoCapitalize="none" keyboardType="url" placeholder="https://" />
        </FormRow>
      )}
      <FormLabel>Type</FormLabel>
      <Choices>
        {(task?.book === 'teachers_guide' || editing?.content_type === GUIDE_TYPE.value ? [...TYPES, GUIDE_TYPE] : TYPES).map((t) => (
          <Choice key={t.value} label={t.label} on={type === t.value} onPress={() => setType(t.value)} />
        ))}
      </Choices>
      <ThumbnailUploadField
        contentType={type}
        value={thumbnail}
        existingCover={editing?.cover}
        onChange={setThumbnail}
      />
      {task ? null : <FormLabel>Who can see it</FormLabel>}
      {task ? null : (
      <Choices>
        {choices.map((c) => (
          <Choice key={c.id} label={`${c.name} library${waitsForReview({ scope: 'institution', school: c.id }, admin, reviewed) ? ' (after review)' : ''}`} on={where.scope === 'institution' && where.school === c.id} onPress={() => setWhere({ scope: 'institution', school: c.id })} />
        ))}
        <Choice label="Only me (draft)" on={where.scope === 'private'} onPress={() => setWhere({ scope: 'private' })} />
        <Choice label={admin && !needsParts('global', type) ? 'All Maple learners' : 'All Maple learners (after review)'} on={where.scope === 'global'} onPress={() => setWhere({ scope: 'global' })} />
      </Choices>
      )}
      {placing ? <PlacementFields placement={placement} onChange={setPlacement} outcomes={outcomes.outcomes} outcomesLoading={outcomes.loading} /> : null}
      {confirming ? <BookPartsFields type={type} parts={parts} onParts={setParts} companion={companion} onCompanion={setCompanion} classLevel={placement.classLevel} subject={placement.subject} /> : null}
      <FormMessage text={problem ?? add.error?.message ?? revise.error?.message ?? uploadThumb.error?.message ?? answer.error?.message} />
      <OpensInSight who={saved}>
        <FormMessage text={saved} good />
      </OpensInSight>
      <PrimaryButton label={action} busy={busy} onPress={save} />
      {editing || task ? (
        <View style={styles.actions}>
          <OutlineButton label="Cancel" onPress={() => onDone()} />
        </View>
      ) : null}
    </FormCard>
  );
}

/** The author's items in review: what was returned to them and why, what waits, and what was approved. */
function MySubmissions({ me, onRevise }: { me: number; onRevise: (item: LibraryItem) => void }) {
  const mine = useLibrary('', true);
  const items = mySubmissions(mine.data ?? [], me);
  if (items.length === 0) return null;
  return (
    <FormCard title="Your Submissions">
      {items.map((item, i) => {
        const badge = reviewBadge(item);
        const review = currentReview(item);
        return (
          <View key={item.id} style={[styles.submission, i > 0 && styles.rule]}>
            <View style={styles.submissionHead}>
              <Text style={styles.submissionTitle}>{item.title}</Text>
              <Badge label={badge.label} tone={badge.tone} />
            </View>
            <Text style={styles.muted}>{placementLine(item)}</Text>
            {review ? <Text style={styles.muted}>{reviewLine(review)}</Text> : null}
            {review?.note ? <Text style={styles.note}>“{review.note}”</Text> : null}
            {item.review_status === 'changes_requested' ? (
              <View style={styles.actions}>
                <OutlineButton label="Revise" accessibilityLabel={`Revise ${item.title}`} onPress={() => onRevise(item)} />
              </View>
            ) : null}
          </View>
        );
      })}
    </FormCard>
  );
}

/** Staff put one of their items on a class's reading list, optionally with a due date. */
function ShareWithClass() {
  const mine = useLibrary('', true);
  const classes = useClasses();
  const share = useShareWithClass();
  const [itemId, setItemId] = useState<string | null>(null);
  const [classId, setClassId] = useState<number | null>(null);
  const [due, setDue] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  if (!mine.data?.length || !classes.data?.length) return null;
  const item = itemId ?? mine.data[0].id;
  const cls = classId ?? classes.data[0].id;

  const submit = async () => {
    let dueDate: string | undefined;
    if (due.trim()) {
      const parsed = parseLessonTime(due, '17:00');
      if (parsed.error || !parsed.value) {
        setProblem(parsed.error);
        return;
      }
      dueDate = parsed.value;
    }
    setProblem(null);
    const shared = await share.submit({ id: item, body: { class: cls, ...(dueDate ? { due_date: dueDate } : {}) } });
    if (shared.status === 'done') setDone(`Shared with ${shared.value.assigned} student${shared.value.assigned === 1 ? '' : 's'}.`);
  };

  return (
    <FormCard title="Share with a Class">
      <FormLabel>Item</FormLabel>
      <Choices>
        {mine.data.slice(0, MAX_SHARE_CHOICES).map((i) => (
          <Choice key={i.id} label={toldApart(i, mine.data ?? [])} on={i.id === item} onPress={() => setItemId(i.id)} />
        ))}
      </Choices>
      <FormLabel>Class</FormLabel>
      <Choices>
        {classes.data.map((c) => (
          <Choice key={c.id} label={c.title} on={c.id === cls} onPress={() => setClassId(c.id)} />
        ))}
      </Choices>
      <Input label="Due date (YYYY-MM-DD, optional)" value={due} onChangeText={setDue} placeholder="2026-11-20" autoCorrect={false} />
      <FormMessage text={problem ?? share.error?.message} />
      <FormMessage text={done} good />
      <PrimaryButton label="Share" busy={share.busy} onPress={submit} />
    </FormCard>
  );
}

/** Staff tools on the Library page: review what waits for them, add and revise items, and set class reading. */
export function LibraryStaff({ choices }: { choices: LibraryChoice[] }) {
  const me = useMe();
  const [editing, setEditing] = useState<LibraryItem | null>(null);
  const [task, setTask] = useState<ContentTask | null>(null);
  const admin = me.data?.role === 'admin';
  const [sent, setSent] = useState<string | null>(null);
  const open = (item: LibraryItem | null, request: ContentTask | null, said: string | null = null) => {
    setEditing(item);
    setTask(request);
    setSent(said);
  };
  const work = editing?.id ?? (task ? `task-${task.id}` : null);
  const form = <AddItem key={work ?? 'new'} choices={choices} admin={admin} editing={editing} task={editing ? null : task} onDone={(said) => open(null, null, said)} />;
  return (
    <View style={styles.panel}>
      <Text style={styles.h2} accessibilityRole="header">
        For Teachers
      </Text>
      <LibraryReview />
      {me.data && !admin ? (
        <ContentRequests onStart={(t) => open(null, t)} />
      ) : null}
      <OpensInSight who={work}>{form}</OpensInSight>
      {work ? null : form}
      <OpensInSight who={sent}>
        <FormMessage text={sent} good />
      </OpensInSight>
      {me.data ? <MySubmissions me={me.data.id} onRevise={(item) => open(item, null)} /> : null}
      <ShareWithClass />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 12 },
  h2: { fontSize: 18, fontWeight: '800', color: FORM.ink },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  submission: { gap: 6, paddingVertical: 10 },
  submissionHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  submissionTitle: { flexShrink: 1, flexBasis: 200, minWidth: 200, flexGrow: 1, fontSize: 14.5, fontWeight: '700', color: FORM.ink },
  muted: { fontSize: 12.5, lineHeight: 18, color: FORM.body },
  note: { fontSize: 13, lineHeight: 19, fontStyle: 'italic', color: FORM.ink },
  rule: { borderTopWidth: 1, borderTopColor: FORM.line },
});
