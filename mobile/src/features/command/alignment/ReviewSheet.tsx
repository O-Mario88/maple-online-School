/**
 * One resource's curriculum review in a sheet: its status, paper label and note, where it maps in the
 * curriculum, and every change made to it. Removing a mapping or changing a status never touches the
 * resource itself.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Badge, Body, Button, Chip, ChipRow, ErrorText, Field, Loading, Row, Section, Type } from '@/components/ui';
import { Sheet, SheetButton } from '@/components/ui/Sheet';
import { Spacing } from '@/constants/theme';
import {
  describeEvent,
  mappingParts,
  mappingPlace,
  PAPER_LABEL_NAMES,
  PAPER_LABELS,
  STATUS_HINTS,
  STATUS_LABELS,
  STATUSES,
  statusTone,
  type AlignmentReview,
  type AlignmentStatus,
  type PaperLabel,
} from '@/lib/curriculum/alignment';

import { useAlignmentChanges, useAlignmentReview, type ResourceRef } from './alignment-api';
import { MappingForm } from './MappingForm';

interface ReviewSheetProps {
  target: ResourceRef;
  onClose: () => void;
}

export function ReviewSheet({ target, onClose }: ReviewSheetProps) {
  const review = useAlignmentReview(target);
  return (
    <Sheet visible title={review.data?.title ?? 'Curriculum review'} onClose={onClose}>
      {review.isPending ? <Loading label="Loading the review" /> : null}
      {review.isError ? <ErrorText message={review.error.message} /> : null}
      {review.data ? <ReviewBody review={review.data} target={target} /> : null}
    </Sheet>
  );
}

function ReviewBody({ review, target }: { review: AlignmentReview; target: ResourceRef }) {
  const changes = useAlignmentChanges(target);
  const detail = [review.class_name, review.subject_name, `reviewed against ${review.level.curriculum.short_name}`].filter(Boolean).join(' · ');
  return (
    <View style={styles.body}>
      <View style={styles.head}>
        <Badge label={STATUS_LABELS[review.status]} tone={statusTone(review.status)} />
        <Type role="meta">{detail}</Type>
      </View>
      {/* Keyed by the last review, so the form starts again from what was saved. */}
      <StatusForm key={review.reviewed_at ?? 'new'} review={review} changes={changes} />
      <Section title="Where it maps" description="A whole resource, or a chapter, section or question of it, against a class, subject and topic.">
        {review.mappings.length === 0 ? <Body muted>Not mapped yet. Map it before marking it aligned.</Body> : null}
        {review.mappings.map((m) => (
          <Row
            key={m.id}
            icon="map"
            title={mappingPlace(m)}
            detail={[mappingParts(m), ...m.competencies.map((c) => c.description), ...m.elements.map((e) => e.name)].join(' · ')}
            badge={<Button label="Remove" variant="tertiary" compact onPress={() => changes.remove.mutateAsync(m.id).catch(() => undefined)} />}
          />
        ))}
        <ErrorText message={changes.remove.error?.message} />
        <MappingForm review={review} onAdd={(input) => changes.add.mutateAsync(input).then(() => changes.save.reset())} error={changes.add.error?.message} />
      </Section>
      <Section title="History" description="Every change, newest first. Kept even when a mapping is removed.">
        {review.history.length === 0 ? <Body muted>No changes yet.</Body> : null}
        {review.history.map((e, i) => (
          <Row key={`${e.at}:${i}`} icon="clock" title={describeEvent(e)} detail={`${e.actor_name || 'A former admin'} · ${when(e.at)}`} />
        ))}
      </Section>
    </View>
  );
}

function when(at: string): string {
  return new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

interface StatusFormProps {
  review: AlignmentReview;
  changes: ReturnType<typeof useAlignmentChanges>;
}

function StatusForm({ review, changes }: StatusFormProps) {
  const paper = review.kind === 'papers';
  const [status, setStatus] = useState<AlignmentStatus>(review.status);
  const [label, setLabel] = useState<PaperLabel>((review.paper_label || 'unclassified') as PaperLabel);
  const [note, setNote] = useState(review.note);
  const changed = status !== review.status || note !== review.note || (paper && label !== review.paper_label);
  const save = () => changes.save.mutateAsync({ status, note, ...(paper ? { paper_label: label } : {}) }).catch(() => undefined);
  return (
    <Section title="Status" description={STATUS_HINTS[status]}>
      <ChipRow>
        {STATUSES.map((s) => (
          <Chip key={s} label={STATUS_LABELS[s]} selected={status === s} onPress={() => setStatus(s)} />
        ))}
      </ChipRow>
      {paper ? (
        <View style={styles.group}>
          <Type role="label">What kind of paper it is</Type>
          <ChipRow>
            {PAPER_LABELS.map((l) => (
              <Chip key={l} label={PAPER_LABEL_NAMES[l]} selected={label === l} onPress={() => setLabel(l)} />
            ))}
          </ChipRow>
          {label === 'official_uneb' ? <Body muted>Say in the note how this paper was authenticated as an official UNEB paper.</Body> : null}
        </View>
      ) : null}
      <Field label="Note" hint="Why this status: what you checked, and against which pages." value={note} onChangeText={setNote} multiline maxLength={2000} />
      <ErrorText message={changes.save.error?.message} />
      <SheetButton label="Save review" primary disabled={!changed} onPress={save} busyLabel="Saving…" />
    </Section>
  );
}

const styles = StyleSheet.create({
  body: { gap: Spacing.four },
  head: { gap: Spacing.two, alignItems: 'flex-start' },
  group: { gap: Spacing.two },
});
