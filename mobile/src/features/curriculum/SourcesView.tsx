import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Badge, Body, Card, Chip, ChipRow, Grid, Section } from '@/components/ui';
import { Radius, Spacing, type Theme, Type } from '@/constants/theme';
import { useStyles } from '@/hooks/use-styles';
import {
  type AssessmentConstruct,
  assessmentSourceLine,
  awaitedConstructsLine,
  constructTopicsByClass,
  guidelineDifference,
  guidelineLine,
  type LevelAssessment,
  plainNote,
  type SourceDocument,
  sourceCountsLine,
  sourceDetail,
  type SourceShelf,
  sourceShelves,
  shelfLine,
  type SubjectAssessment,
} from '@/lib/curriculum/sources';
import type { IconName } from '@/lib/icons';

const SHELF_ICONS: Record<SourceShelf['kind'], IconName> = {
  framework: 'map',
  syllabus: 'book',
  assessment_framework: 'target',
  assessment_guidelines: 'clipboard',
  sample_items: 'list',
  prototype: 'library',
  teachers_guide: 'cap',
  learners_book: 'bookmark',
  guideline: 'doc',
};

/** A shelf holding this many documents takes the full width and lists them in columns. */
const WIDE_SHELF = 5;

const STATUS_LABELS: Record<LevelAssessment['status'], string> = {
  draft: 'Draft · not yet offered',
  pending_approval: 'Awaiting approval',
  approved: 'Approved',
  active: 'Current curriculum',
};

/**
 * How a level's subjects are assessed at the end of the cycle (docs/curriculum-ncdc.md, N2): each subject's
 * assessment constructs and papers from the assessment framework, with the pages they come from; then the constructs
 * each subject's assessment guidelines give, with the topics that count towards them (N5b).
 */
export function AssessmentView({ assessment, levelName }: { assessment: LevelAssessment; levelName: string }) {
  const { styles } = useStyles(makeStyles);
  const draft = assessment.status === 'draft';
  const source = assessmentSourceLine(assessment);
  return (
    <Section title="End-of-cycle assessment" description={`${levelName} · ${assessment.version_label} · constructs and papers for each subject`}>
      <Card>
        <View style={styles.badges}>
          <Badge label={STATUS_LABELS[assessment.status]} tone={draft ? 'warning' : 'good'} />
          <Badge label={`${assessment.subjects.length} subjects`} tone="accent" />
        </View>
        <Body>
          At the end of the cycle each subject is examined by its constructs, the unifying concepts that group its topics and their outcomes, in the papers shown. The Activity of
          Integration at the end of each topic is reported to parents and never counts towards the national grade.
        </Body>
        {draft ? (
          <Body muted>
            The classes of this level keep their current topics until the new syllabuses are imported; this shows how the new curriculum will be assessed.
          </Body>
        ) : null}
        {source ? <Body muted>{`Source: ${source}`}</Body> : null}
      </Card>
      <Grid min={200}>
        {assessment.subjects.map((s) => (
          <View
            key={s.id}
            style={styles.subject}
            accessible
            accessibilityLabel={`${s.name}: ${s.constructs} ${s.constructs === 1 ? 'construct' : 'constructs'}, ${s.papers} ${s.papers === 1 ? 'paper' : 'papers'}`}>
            <View style={styles.subjectHead}>
              <Text style={styles.subjectName} numberOfLines={2}>
                {s.name}
              </Text>
              <Text style={styles.code}>{s.code}</Text>
            </View>
            <View style={styles.figures}>
              <Figure value={s.constructs} label={s.constructs === 1 ? 'construct' : 'constructs'} />
              <Figure value={s.papers} label={s.papers === 1 ? 'paper' : 'papers'} />
            </View>
            {s.guideline ? <Badge label="Guidelines held" tone="good" /> : null}
            {s.constructs_awaited ? <Badge label="Awaiting guidelines" tone="warning" /> : null}
          </View>
        ))}
      </Grid>
      <ConstructsCard subjects={assessment.subjects} />
    </Section>
  );
}

/**
 * The constructs each subject's assessment guidelines give, one subject at a time, each with the topics that count
 * towards it by class; then the subjects whose topics are in while their guidelines are awaited.
 */
function ConstructsCard({ subjects }: { subjects: readonly SubjectAssessment[] }) {
  const { styles } = useStyles(makeStyles);
  const held = subjects.filter((s) => s.guideline);
  const [chosen, setChosen] = useState<number | null>(null);
  const awaited = awaitedConstructsLine(subjects);
  if (held.length === 0 && !awaited) return null;
  const subject = held.find((s) => s.id === chosen) ?? held[0];
  const difference = subject ? guidelineDifference(subject) : null;
  return (
    <Card title="Constructs and their topics" subtitle="As each subject’s assessment guidelines link them" icon="clipboard">
      {subject ? (
        <>
          <ChipRow>
            {held.map((s) => (
              <Chip key={s.id} label={s.name} selected={s.id === subject.id} onPress={() => setChosen(s.id)} />
            ))}
          </ChipRow>
          <Text style={styles.heldDetail}>{guidelineLine(subject)}</Text>
          {difference ? <Body muted>{difference}</Body> : null}
          <View>
            {subject.guideline?.constructs.map((c) => (
              <ConstructRow key={c.number} construct={c} />
            ))}
          </View>
        </>
      ) : null}
      {awaited ? (
        <View style={styles.group}>
          <Text style={styles.groupLabel}>Constructs awaiting the subject’s assessment guidelines</Text>
          <View style={styles.badges}>
            {subjects
              .filter((s) => s.constructs_awaited)
              .map((s) => (
                <Badge key={s.id} label={`${s.name} · ${s.constructs} ${s.constructs === 1 ? 'construct' : 'constructs'}`} tone="warning" />
              ))}
          </View>
          <Body muted>Their topics are imported; each is linked to its constructs once Maple holds the subject’s guidelines.</Body>
        </View>
      ) : null}
    </Card>
  );
}

/** One construct: its number and name, the other name its guidelines use, what it covers and its topics by class. */
function ConstructRow({ construct }: { construct: AssessmentConstruct }) {
  const { styles } = useStyles(makeStyles);
  const groups = constructTopicsByClass(construct);
  return (
    <View style={styles.construct} accessible accessibilityLabel={`Construct ${construct.number}: ${construct.name}, ${construct.topics.length} topics`}>
      <View style={styles.constructHead}>
        <Text style={styles.constructNumber}>{construct.number}</Text>
        <View style={styles.constructText}>
          <Text style={styles.constructName}>{construct.name}</Text>
          {construct.other_name ? <Text style={styles.heldDetail}>{`Also called ${construct.other_name}`}</Text> : null}
          {construct.description ? <Text style={styles.constructDescription}>{construct.description}</Text> : null}
        </View>
      </View>
      {groups.length === 0 ? <Text style={[styles.heldDetail, styles.constructTopics]}>Its topics are linked once Maple imports the subject’s syllabus.</Text> : null}
      {groups.map((g) => (
        <View key={g.className} style={styles.constructTopics}>
          <Text style={styles.groupLabel}>{g.className}</Text>
          <View style={styles.badges}>
            {g.topics.map((name) => (
              <Badge key={name} label={name} />
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

function Figure({ value, label }: { value: number; label: string }) {
  const { styles } = useStyles(makeStyles);
  return (
    <View style={styles.figure}>
      <Text style={styles.figureValue}>{value}</Text>
      <Text style={styles.figureLabel}>{label}</Text>
    </View>
  );
}

/**
 * The NCDC documents behind a level, grouped by kind: what Maple holds and works from, what it keeps for
 * reference only and why, and what it still awaits; then the documents that serve every level.
 */
export function SourceLibrary({ levelName, sources, shared }: { levelName: string; sources: readonly SourceDocument[]; shared: readonly SourceDocument[] }) {
  if (sources.length === 0 && shared.length === 0) return null;
  const shelves = sourceShelves(sources);
  const isWide = (s: SourceShelf) => s.held.length >= WIDE_SHELF;
  return (
    <Section title="Source documents" description={`${levelName} · ${sourceCountsLine(sources)} · the documents Maple's curriculum is written from`}>
      {shelves.filter(isWide).map((shelf) => (
        <ShelfCard key={shelf.kind} shelf={shelf} wide />
      ))}
      <Grid min={340}>
        {shelves
          .filter((s) => !isWide(s))
          .map((shelf) => (
            <ShelfCard key={shelf.kind} shelf={shelf} />
          ))}
        {shared.length > 0 ? (
          <Card title="For every level" subtitle={sourceCountsLine(shared)} icon="globe">
            {shared.map((d) => (
              <HeldLine key={d.code} doc={d} />
            ))}
          </Card>
        ) : null}
      </Grid>
    </Section>
  );
}

/** A shelf of one kind. A wide shelf (the syllabuses) lists its held documents in columns. */
function ShelfCard({ shelf, wide = false }: { shelf: SourceShelf; wide?: boolean }) {
  const { styles } = useStyles(makeStyles);
  const held = shelf.held.map((d) => <HeldLine key={d.code} doc={d} byName={shelf.kind === 'syllabus'} />);
  // A subject's editions read well as chips; a document covering several subjects needs its full title.
  const chips = shelf.reference.flatMap((d, i) => (d.subject_name ? [{ code: d.code, label: shelf.referenceLabels[i] }] : []));
  const titled = shelf.reference.flatMap((d, i) => (d.subject_name ? [] : [{ code: d.code, label: shelf.referenceLabels[i] }]));
  return (
    <Card title={shelf.label} subtitle={shelfLine(shelf)} icon={SHELF_ICONS[shelf.kind]}>
      {wide && held.length > 0 ? <Grid min={240}>{held}</Grid> : held}
      {shelf.reference.length > 0 ? (
        <View style={styles.group}>
          <Text style={styles.groupLabel}>For reference</Text>
          {titled.map((r) => (
            <Text key={r.code} style={styles.referenceTitle}>
              {r.label}
            </Text>
          ))}
          {chips.length > 0 ? (
            <View style={styles.badges}>
              {chips.map((c) => (
                <Badge key={c.code} label={c.label} />
              ))}
            </View>
          ) : null}
          {shelf.referenceNotes.map((n) => (
            <Body key={n} muted>
              {n}
            </Body>
          ))}
        </View>
      ) : null}
      {shelf.awaited.length > 0 ? (
        <View style={styles.group}>
          <Text style={styles.groupLabel}>Awaited</Text>
          <View style={styles.badges}>
            {shelf.awaitedLabels.map((l, i) => (
              <Badge key={shelf.awaited[i].code} label={l} tone="warning" />
            ))}
          </View>
        </View>
      ) : null}
    </Card>
  );
}

/** A held document: its subject or title, its authority, year and ISBN, and Maple's note. */
function HeldLine({ doc, byName = false }: { doc: SourceDocument; byName?: boolean }) {
  const { styles } = useStyles(makeStyles);
  const name = byName && doc.subject_name ? doc.subject_name : doc.title;
  const note = plainNote(doc.note);
  const detail = doc.status === 'awaiting' ? `Awaited · ${doc.authority}` : sourceDetail(doc);
  return (
    <View style={styles.held} accessible accessibilityLabel={`${name}, ${detail}`}>
      <Text style={styles.heldName}>{name}</Text>
      <Text style={styles.heldDetail}>{detail}</Text>
      {note ? <Text style={styles.heldDetail}>{note}</Text> : null}
    </View>
  );
}

function makeStyles(t: Theme) {
  return StyleSheet.create({
    badges: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
    subject: {
      padding: Spacing.three,
      gap: Spacing.two,
      borderRadius: Radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.border,
      backgroundColor: t.backgroundElement,
    },
    subjectHead: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
    subjectName: { ...Type.bodyStrong, color: t.text, flex: 1 },
    code: { ...Type.caption, color: t.textMuted, fontVariant: ['tabular-nums'], letterSpacing: 0.4 },
    figures: { flexDirection: 'row', gap: Spacing.four },
    figure: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.one },
    figureValue: { ...Type.heading, color: t.accentText, fontVariant: ['tabular-nums'] },
    figureLabel: { ...Type.small, color: t.textSecondary },
    held: {
      gap: Spacing.half,
      paddingVertical: Spacing.two,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: t.border,
    },
    heldName: { ...Type.body, color: t.text },
    heldDetail: { ...Type.small, color: t.textMuted },
    referenceTitle: { ...Type.small, color: t.textSecondary },
    group: { gap: Spacing.two, paddingTop: Spacing.two },
    groupLabel: { ...Type.caption, color: t.textSecondary, textTransform: 'uppercase', letterSpacing: 0.6 },
    construct: {
      gap: Spacing.two,
      paddingVertical: Spacing.three,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.border,
    },
    constructHead: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three },
    constructNumber: {
      ...Type.bodyStrong,
      color: t.accentText,
      backgroundColor: t.accentSoft,
      minWidth: 28,
      paddingVertical: Spacing.half,
      borderRadius: Radius.sm,
      textAlign: 'center',
      overflow: 'hidden',
      fontVariant: ['tabular-nums'],
    },
    constructText: { flex: 1, gap: Spacing.half },
    constructName: { ...Type.bodyStrong, color: t.text },
    constructDescription: { ...Type.small, color: t.textSecondary },
    constructTopics: { gap: Spacing.one, paddingLeft: 28 + Spacing.three },
  });
}
