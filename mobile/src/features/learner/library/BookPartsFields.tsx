import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Badge } from '@/components/ui';
import { TypeScale } from '@/constants/maple';
import { Choice, Choices, FORM, FormLabel } from '@/features/shared/DesignForm';
import { type BookPart, isGuide, type PartChoice, partsFor, partsProgress, togglePart } from '@/lib/library/book-parts';
import { useMapleBooks } from '@/lib/library/queries';

interface Props {
  type: string;
  parts: readonly BookPart[];
  onParts: (next: BookPart[]) => void;
  /** The learner's book a teacher's guide goes with, or null. */
  companion: string | null;
  onCompanion: (next: string | null) => void;
  /** The class and subject the item is placed on, which the guide's learner's books are drawn from. */
  classLevel: number | null;
  subject: number | null;
}

function PartList({ choices, parts, onParts }: { choices: readonly PartChoice[]; parts: readonly BookPart[]; onParts: (next: BookPart[]) => void }) {
  return (
    <Choices multiple>
      {choices.map((p) => (
        <Choice key={p.key} multiple label={p.label} on={parts.includes(p.key)} onPress={() => onParts(togglePart(parts, p.key))} />
      ))}
    </Choices>
  );
}

function CompanionBook({ companion, onCompanion, classLevel, subject }: Pick<Props, 'companion' | 'onCompanion' | 'classLevel' | 'subject'>) {
  const books = useMapleBooks(classLevel, subject);
  if (classLevel === null || subject === null) return <Text style={styles.hint}>Choose its class and subject to pair it with a learner’s book.</Text>;
  if (books.isPending) return <ActivityIndicator color={FORM.blue} accessibilityLabel="Loading Maple’s learner’s books" />;
  const list = books.data ?? [];
  if (list.length === 0) return <Text style={styles.hint}>No Maple learner’s book for this class and subject yet; pair it once one is published.</Text>;
  return (
    <Choices>
      <Choice label="Not paired yet" on={companion === null} onPress={() => onCompanion(null)} />
      {list.map((b) => (
        <Choice key={b.id} label={b.title} on={companion === b.id} onPress={() => onCompanion(b.id)} />
      ))}
    </Choices>
  );
}

/**
 * The parts a Maple learner's book or teacher's guide chapter holds (docs/curriculum-ncdc.md, N6b). Its author
 * confirms each before submitting it, and a guide names the learner's book it goes with.
 */
export function BookPartsFields({ type, parts, onParts, companion, onCompanion, classLevel, subject }: Props) {
  const guide = isGuide(type);
  const { required, optional } = partsFor(type);
  const progress = partsProgress(type, parts);
  const complete = progress.done === progress.of;
  return (
    <View style={styles.box}>
      <View style={styles.head}>
        <Text style={styles.heading}>{guide ? 'What this guide chapter holds' : 'What this chapter holds'}</Text>
        <Badge label={`${progress.done} of ${progress.of} confirmed`} tone={complete ? 'good' : 'warning'} />
      </View>
      <Text style={styles.hint}>
        {guide
          ? 'Confirm each part the teacher needs to teach the chapter. A teacher’s guide carries the answers, so only staff ever see it, never learners or parents.'
          : 'Confirm each part a learner’s book chapter must hold before Maple’s reviewers read it.'}
      </Text>
      <PartList choices={required} parts={parts} onParts={onParts} />
      {optional.length > 0 ? (
        <>
          <FormLabel>The whole book, on the chapter that carries it</FormLabel>
          <PartList choices={optional} parts={parts} onParts={onParts} />
        </>
      ) : null}
      {guide ? (
        <>
          <FormLabel>Learner’s book it goes with</FormLabel>
          <CompanionBook companion={companion} onCompanion={onCompanion} classLevel={classLevel} subject={subject} />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8, padding: 14, borderRadius: 10, borderWidth: 1, borderColor: FORM.line },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  heading: { ...TypeScale.body, flexShrink: 1, fontWeight: '800', color: FORM.ink },
  hint: { ...TypeScale.meta, color: FORM.body },
});
