/**
 * The Subject Library's pieces: a subject's row, a digital book's card, a file's tile, the rows of a
 * resource, a recorded lesson and a past paper, and the headed cards they sit in. Every one opens through
 * openResource, so a book lands in the library's reader, a lesson in the lesson player and a paper in the
 * past papers' exam simulator.
 */
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { iconArt, Image, type Tone } from '@/components/picture';
import { Badge, type BadgeTone, Button, Tap, Type, useShell } from '@/components/ui';
import { IconSize, Maple, Radii, Space } from '@/constants/maple';
import { API_URL } from '@/lib/api/client';
import type { IconName } from '@/lib/icons';
import { paperKind } from '@/lib/curriculum/alignment';
import { coverSource, typeLabel } from '@/lib/library/library';

import { activityLine, type ActivitySummary, attemptBadge } from './activity';
import { exerciseBadge, exerciseLine, type ExerciseSummary } from './exercise';
import { type LibrarySubject, minutes, plural, type PracticePaper, type SubjectLesson, type SubjectResource } from './subject-library';
import { type ProjectSummary, projectLine, teamBadge } from './project';
import { openResource } from './subjects-api';
import { paperHref, questionLine, questionTitle, type TopicQuestion } from './topic-workspace';

const TYPE_ICON: Readonly<Record<string, IconName>> = {
  textbook: 'book',
  pdf: 'doc',
  document: 'doc',
  notes: 'notes',
  video: 'video',
  slides: 'screen',
  worksheet: 'clipboard',
  assignment: 'clipboard',
  project: 'folder',
};
export const typeIcon = (contentType: string): IconName => TYPE_ICON[contentType] ?? 'doc';

/** A subject's tile in the list and a digital book's cover, as the reference draws them at 1440 wide. */
const SUBJECT_TILE = 36;
const COVER_WIDTH = 104;
const COVER_HEIGHT = 120;

const SUBJECT_LOOKS: readonly (readonly [RegExp, IconName, Tone])[] = [
  [/math/i, 'calculator', 'blue'],
  [/physic|chemis/i, 'atom', 'green'],
  [/scien|biolog/i, 'flask', 'green'],
  [/agric/i, 'leaf', 'green'],
  [/social|history|geograph|citizen/i, 'globe', 'teal'],
  [/ict|comput|technolog/i, 'screen', 'amber'],
  [/religi|christian|islam/i, 'bulb', 'amber'],
  [/art|music|creative/i, 'image', 'red'],
  [/english|literat|language|kiswahili|french/i, 'book', 'slate'],
];

/** A subject's icon and tone, from its name; a book for any subject without one. */
export function subjectLook(name: string): { icon: IconName; tone: Tone } {
  const found = SUBJECT_LOOKS.find(([re]) => re.test(name));
  return found ? { icon: found[1], tone: found[2] } : { icon: 'book', tone: 'slate' };
}

/** A tinted icon tile, in one of the platform's tile tones. */
export function ToneTile({ icon, tone = 'blue', size = 40 }: { icon: IconName; tone?: Tone; size?: number }) {
  return <Image decorative source={iconArt(icon, tone)} style={{ width: size, height: size }} />;
}

interface SubjectRowProps {
  subject: LibrarySubject;
  total: number;
  selected: boolean;
  /** On a desk a row picks the subject beside the list; on a phone it opens the subject's page. */
  onPress: () => void;
  asLink: boolean;
  /** A rule above the row, between the rows of a list. */
  divided?: boolean;
}

export function SubjectRow({ subject, total, selected, onPress, asLink, divided = false }: SubjectRowProps) {
  const look = subjectLook(subject.name);
  return (
    <Tap
      role={asLink ? 'link' : 'button'}
      selected={asLink ? undefined : selected}
      hint={asLink ? 'Opens the subject' : 'Shows the subject'}
      onPress={onPress}
      style={[s.subject, divided && s.divided, selected && s.subjectOn]}
      hoverStyle={s.hover}>
      <ToneTile icon={look.icon} tone={look.tone} size={SUBJECT_TILE} />
      <View style={s.grow}>
        <Type role="button" lines={2}>
          {subject.name}
        </Type>
        <Type role="meta">{plural(total, 'resource', 'resources')}</Type>
      </View>
      <Icon name="chevronRight" size={IconSize.inline} color={selected ? Maple.blue : Maple.secondary} />
    </Tap>
  );
}

/** A digital book: its cover, what it is, how far the learner read, and the button that opens it in the reader. */
export function BookCard({ book, percent, curriculum }: { book: SubjectResource; percent: number | null; curriculum: string }) {
  const line = ['Digital Book', curriculum, book.topic_name].filter(Boolean).join(' · ');
  const open = () => openResource({ kind: 'item', id: book.id });
  const cover = coverSource(book.cover, API_URL);
  return (
    <View style={s.book}>
      <Tap role="link" label={`${book.title}, ${line}`} hint="Opens it in the reader" onPress={open}>
        {cover ? (
          <Image decorative source={cover} style={s.cover} contentFit="cover" />
        ) : (
          <View style={[s.cover, s.coverBlank]}>
            <Icon name="book" size={IconSize.feature} color={Maple.blue} />
          </View>
        )}
      </Tap>
      <View style={s.bookText}>
        <Type role="cardTitle" lines={2}>
          {book.title}
        </Type>
        <Type role="meta">{line}</Type>
        {percent === null ? null : (
          <View style={s.meter}>
            <View style={s.track} accessible accessibilityRole="progressbar" accessibilityLabel="Read" accessibilityValue={{ min: 0, max: 100, now: Math.round(percent) }}>
              <View style={[s.fill, { width: `${Math.min(100, Math.max(0, percent))}%` }]} />
            </View>
            <Type role="label">{`${Math.round(percent)}%`}</Type>
          </View>
        )}
      </View>
      <Button label={percent === null ? 'Open Book' : 'Continue Reading'} icon="book" size="compact" onPress={open} />
    </View>
  );
}

/** A file of the books shelf (a PDF, slides, a document): its cover or icon and type; it opens in the reader. */
export function FileTile({ item }: { item: SubjectResource }) {
  const type = typeLabel(item.content_type);
  const cover = coverSource(item.cover, API_URL);
  return (
    <Tap role="link" hint="Opens it in the reader" onPress={() => openResource({ kind: 'item', id: item.id })} style={s.file} hoverStyle={s.hover}>
      {cover ? <Image decorative source={cover} style={s.thumb} contentFit="cover" /> : <ToneTile icon={typeIcon(item.content_type)} size={56} />}
      <View style={s.grow}>
        <Type role="label" lines={2}>
          {item.title}
        </Type>
        <Type role="meta">{type}</Type>
      </View>
    </Tap>
  );
}

interface ResourceRowProps {
  id: string;
  title: string;
  contentType: string;
  /** The subject, topic or how far the learner is, under the title. */
  detail?: string;
  /** How far the learner has read or watched, 0 to 100, from their saved progress. */
  percent?: number | null;
  /** A badge beside it, such as what the curriculum review decided, and the words it reads as. */
  badge?: { label: string; tone: BadgeTone } | null;
}

export function ResourceRow({ id, title, contentType, detail, percent, badge }: ResourceRowProps) {
  const type = typeLabel(contentType);
  const done = percent === null || percent === undefined ? '' : `${Math.round(percent)}% done`;
  const line = [type, detail, done].filter(Boolean).join(' · ');
  return (
    <Row hint={contentType === 'video' ? 'Plays the video' : 'Opens it in the reader'} icon={typeIcon(contentType)} title={title} line={line} onPress={() => openResource({ kind: 'item', id })}>
      {badge ? <Badge label={badge.label} tone={badge.tone} /> : null}
    </Row>
  );
}

export function LessonRow({ lesson, topic }: { lesson: SubjectLesson; topic?: string }) {
  const line = ['Recorded lesson', topic, minutes(lesson.seconds)].filter(Boolean).join(' · ');
  return (
    <Row hint="Opens the lesson player" icon="play" title={lesson.title} line={line} onPress={() => openResource({ kind: 'lesson', id: lesson.id })}>
      {lesson.done ? <Badge label="Attended" tone="good" /> : null}
    </Row>
  );
}

/** "PLE 2023 · Paper 1 · 60 min · 20 questions" */
export function paperLine(p: PracticePaper): string {
  return [`${p.exam} ${p.year}`, p.paper, p.section, minutes(p.minutes * 60), plural(p.questions, 'question', 'questions')].filter(Boolean).join(' · ');
}

/** A paper in the subject's list; `sat` once the learner has finished it (its answers are under Past Papers, Recent Practice). */
export function PaperRow({ paper, sat = false }: { paper: PracticePaper; sat?: boolean }) {
  const line = paperLine(paper);
  const kind = paperKind(paper.label);
  return (
    <Row hint="Opens the paper to practise" icon="doc" title={paper.title} line={line} onPress={() => openResource({ kind: 'paper', id: paper.id })}>
      {kind ? <Badge label={kind} tone="neutral" /> : null}
      {sat ? <Badge label="Sat" tone="good" /> : null}
      {paper.saved ? <Badge label="Saved" tone="info" /> : null}
    </Row>
  );
}

/** A past paper question mapped to a topic, opening the paper's own page. */
export function QuestionRow({ question }: { question: TopicQuestion }) {
  const title = questionTitle(question.paper);
  const line = questionLine(question);
  const kind = paperKind(question.paper.label);
  return (
    <Row hint="Opens the past paper" icon="doc" title={title} line={line} onPress={() => router.push(paperHref(question.paper))}>
      {kind ? <Badge label={kind} tone="neutral" /> : null}
    </Row>
  );
}

/** An Activity of Integration in its subject's list; it opens in place (?activity=). */
/** An Activity of Integration, or a practical on the Practicals tab (?practical=). */
export function ActivityRow({ activity, practical = false }: { activity: ActivitySummary; practical?: boolean }) {
  const line = activityLine(activity);
  const badge = attemptBadge(activity.attempt_status);
  const open = () => router.setParams(practical ? { practical: String(activity.id) } : { activity: String(activity.id) });
  return (
    <Row hint={practical ? 'Opens the practical' : 'Opens the activity'} icon={practical ? 'flask' : 'bulb'} title={activity.title} line={line} onPress={open}>
      {badge ? <Badge label={badge.label} tone={badge.tone} /> : null}
    </Row>
  );
}

export function ExerciseRow({ exercise }: { exercise: ExerciseSummary }) {
  const line = exerciseLine(exercise);
  const badge = exerciseBadge(exercise);
  return (
    <Row hint="Opens the exercise" icon="edit" title={exercise.title} line={line} onPress={() => router.setParams({ exercise: String(exercise.id) })}>
      {badge ? <Badge label={badge.label} tone={badge.tone} /> : null}
    </Row>
  );
}

export function ProjectRow({ project }: { project: ProjectSummary }) {
  const line = projectLine(project);
  const badge = teamBadge(project.team_status);
  return (
    <Row hint="Opens the project" icon="target" title={project.title} line={line} onPress={() => router.setParams({ project: String(project.id) })}>
      {badge ? <Badge label={badge.label} tone={badge.tone} /> : null}
    </Row>
  );
}

interface RowProps {
  hint: string;
  icon: IconName;
  title: string;
  line: string;
  onPress: () => void;
  children?: ReactNode;
}

/** A row is read by the title, line and badges it shows (WCAG 2.5.3); what it opens is its hint. */
function Row({ hint, icon, title, line, onPress, children }: RowProps) {
  return (
    <Tap role="link" hint={hint} onPress={onPress} style={s.row} hoverStyle={s.hover}>
      <ToneTile icon={icon} />
      <View style={s.rowBody}>
        <View style={s.rowText}>
          <Type role="label" lines={2}>
            {title}
          </Type>
          <Type role="meta" lines={1}>
            {line}
          </Type>
        </View>
        {children ? <View style={s.badges}>{children}</View> : null}
      </View>
      <Icon name="chevronRight" size={IconSize.inline} color={Maple.secondary} />
    </Tap>
  );
}

/** A bordered list of rows. */
export function RowList({ children }: { children: ReactNode }) {
  return <View style={s.list}>{children}</View>;
}

/** A heading with its icon, as the reference heads each card and shelf. */
export function Heading({ icon, title, action }: { icon?: IconName; title: string; action?: ReactNode }) {
  const { wide } = useShell();
  const tight = !wide && !!action;
  return (
    <View style={[s.heading, tight && s.headingPhone]}>
      {icon ? <Icon name={icon} size={IconSize.standard} color={Maple.blue} /> : null}
      <Type role="cardTitle" style={tight ? s.headingWords : s.grow}>
        {title}
      </Type>
      {action}
    </View>
  );
}

interface PanelProps {
  title?: string;
  icon?: IconName;
  action?: ReactNode;
  /** The heading on a tinted band across the top of the card (Continue Learning in the reference). */
  band?: boolean;
  children: ReactNode;
}

/** A white card with a heading, for the columns beside the subject. */
export function Panel({ title, icon, action, band = false, children }: PanelProps) {
  const heading = title ? <Heading icon={icon} title={title} action={action} /> : null;
  return (
    <View style={s.panel}>
      {band && heading ? <View style={s.band}>{heading}</View> : heading}
      {children}
    </View>
  );
}

/** The narrowest a row's title may get before its badges move under it, as on a phone. */
const ROW_TEXT_MIN = 160;

const s = StyleSheet.create({
  grow: { flex: 1, minWidth: 0, gap: Space.xxs },
  hover: { backgroundColor: Maple.blueSoft },
  subject: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingVertical: Space.xs, paddingHorizontal: Space.sm, borderLeftWidth: 2, borderLeftColor: 'transparent' },
  divided: { borderTopWidth: 1, borderTopColor: Maple.border },
  subjectOn: { backgroundColor: Maple.blueSoft, borderLeftColor: Maple.blue },
  book: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.md, padding: Space.md, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.card, backgroundColor: Maple.white },
  bookText: { flex: 1, minWidth: 200, gap: Space.xxs },
  cover: { width: COVER_WIDTH, height: COVER_HEIGHT, borderRadius: Radii.control },
  coverBlank: { backgroundColor: Maple.blueSoft, alignItems: 'center', justifyContent: 'center' },
  meter: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, marginTop: Space.xs },
  track: { flex: 1, height: 6, borderRadius: Radii.pill, backgroundColor: Maple.blueSoft, overflow: 'hidden' },
  fill: { height: 6, backgroundColor: Maple.blue },
  file: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, padding: Space.sm, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.card, backgroundColor: Maple.white },
  thumb: { width: 56, height: 72, borderRadius: Radii.control },
  list: { backgroundColor: Maple.white, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.card, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingVertical: Space.sm, paddingHorizontal: Space.md, borderBottomWidth: 1, borderBottomColor: Maple.border },
  rowBody: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: Space.sm, rowGap: Space.xs },
  rowText: { flexGrow: 1, flexShrink: 1, flexBasis: ROW_TEXT_MIN, minWidth: ROW_TEXT_MIN, gap: Space.xxs },
  badges: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.xs },
  heading: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  headingPhone: { flexWrap: 'wrap' },
  headingWords: { flexGrow: 1, flexShrink: 1, flexBasis: 180, minWidth: 180 },
  panel: { backgroundColor: Maple.white, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.panel, padding: Space.md, gap: Space.sm, overflow: 'hidden' },
  band: { backgroundColor: Maple.blueSoft, marginTop: -Space.md, marginHorizontal: -Space.md, paddingHorizontal: Space.md, paddingVertical: Space.sm },
});
