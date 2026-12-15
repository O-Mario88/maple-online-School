/**
 * One subject, as the middle of the Subject Library shows it on a desk and its own page shows it on a
 * phone: its name, class and curriculum with everything it holds, a count of each kind of resource (each
 * opens its tab), and the tabs Books, Past Papers, Video Lessons, Notes, Worksheets and Topic Explorer, with
 * Exercises, Activities of Integration, Practicals and Project Work once the subject has some. The tab, topic, exercise,
 * activity, practical and project sit in the address (?tab=, ?topic=, ?exercise=, ?activity=, ?practical=, ?project=),
 * so Back from a reader, paper or lesson returns to them.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { type Tone, toneColors } from '@/components/picture';
import { Button, ErrorText, Loading, type TabItem, Tabs, Tap, Type } from '@/components/ui';
import { IconSize, Maple, Radii, Space } from '@/constants/maple';
import type { IconName } from '@/lib/icons';

import { type ChipCounts, chipCounts, defaultShelf, levelLabel, type LibrarySubject, papersFor, parseShelf, parseTopic, type PracticePaper, type ShelfKey, shelvesFor, subjectTotal, type WorkCounts } from './subject-library';
import { parseActivity } from './activity';
import { parseExercise } from './exercise';
import { parseProject } from './project';
import { subjectLook } from './SubjectParts';
import { Shelf } from './SubjectShelves';
import { openResource, useProgress, useSubjectPage } from './subjects-api';

/** Every past paper the past papers page offers, as it loads. */
export interface PaperIndex {
  list: readonly PracticePaper[];
  pending: boolean;
  error: string | null;
}

const CHIPS: readonly { key: keyof ChipCounts; one: string; many: string; icon: IconName; tone: Tone; shelf: ShelfKey }[] = [
  { key: 'books', one: 'Digital Book', many: 'Digital Books', icon: 'book', tone: 'blue', shelf: 'books' },
  { key: 'videos', one: 'Video Lesson', many: 'Video Lessons', icon: 'play', tone: 'slate', shelf: 'videos' },
  { key: 'papers', one: 'Past Paper', many: 'Past Papers', icon: 'doc', tone: 'green', shelf: 'papers' },
  { key: 'notes', one: 'Note', many: 'Notes', icon: 'notes', tone: 'amber', shelf: 'notes' },
  { key: 'worksheets', one: 'Worksheet', many: 'Worksheets', icon: 'clipboard', tone: 'red', shelf: 'worksheets' },
  { key: 'other', one: 'Other Resource', many: 'Other Resources', icon: 'layers', tone: 'teal', shelf: 'books' },
];

const SHELF_ICONS: Readonly<Record<ShelfKey, IconName>> = { books: 'book', papers: 'doc', videos: 'play', notes: 'notes', worksheets: 'list', topics: 'share', exercises: 'edit', activities: 'bulb', practicals: 'flask', projects: 'target' };
const tabsFor = (work: WorkCounts): TabItem<ShelfKey>[] => shelvesFor(work).map((t) => ({ ...t, icon: SHELF_ICONS[t.key] }));

const pick = (tab: ShelfKey) => router.setParams({ tab, topic: undefined, exercise: undefined, activity: undefined, practical: undefined, project: undefined });

export function SubjectPanel({ subject, curriculum, papers }: { subject: LibrarySubject; curriculum: string; papers: PaperIndex }) {
  const page = useSubjectPage(subject.key);
  const progress = useProgress();
  const params = useLocalSearchParams<{ tab?: string; topic?: string; exercise?: string; activity?: string; practical?: string; project?: string; book?: string; bookTitle?: string }>();
  const activities = page.data?.activities ?? [];
  const practicals = page.data?.practicals ?? [];
  const projects = page.data?.projects ?? [];
  const exercises = page.data?.exercises ?? [];
  const work: WorkCounts = { exercises: exercises.length, activities: activities.length, practicals: practicals.length, projects: projects.length };
  const mine = papersFor(subject, papers.list);
  const counts = chipCounts(page.data?.subject ?? subject, mine.length);
  const shelf = parseShelf(params.tab, work) ?? defaultShelf(counts);
  const total = subjectTotal(page.data?.subject ?? subject, mine.length);
  const course = subject.class;
  const look = subjectLook(subject.name);
  const openedBookId = typeof params.book === 'string' && params.book ? params.book : null;
  const openedBookMatch = openedBookId ? page.data?.resources.find((r) => r.id === openedBookId) : undefined;
  const openedBookTitle = openedBookMatch?.title ?? (typeof params.bookTitle === 'string' && params.bookTitle ? params.bookTitle : 'Selected Book');
  const openedBookDetail = [subject.name, openedBookMatch?.topic_name ?? levelLabel(subject.level.name)].filter(Boolean).join(' · ');
  return (
    <View style={st.stack}>
      <View style={st.panel}>
        <View style={st.head}>
          <View style={st.badge}>
            <Icon name={look.icon} size={IconSize.feature} color={Maple.white} />
          </View>
          <View style={st.grow}>
            <Type role="displayCard">{subject.name}</Type>
            <Type role="bodySecondary">{[`${levelLabel(subject.level.name)} Curriculum`, `${total} ${total === 1 ? 'Resource' : 'Resources'}`].join(' • ')}</Type>
          </View>
          <View style={st.bookActions}>
            <Button
              label="Open Subject Hub"
              size="compact"
              icon="layers"
              onPress={() => openResource({ kind: 'subject', key: subject.key })}
            />
            {course === null ? null : <Button label="Subject Overview" variant="secondary" size="compact" icon="info" onPress={() => router.push({ pathname: '/learn/course', params: { id: String(course) } })} />}
          </View>
        </View>
        <View style={st.chips}>
          {CHIPS.map((c) => {
            const n = counts[c.key];
            const label = n === 1 ? c.one : c.many;
            const colors = toneColors(c.tone);
            return (
              <Tap key={c.key} role="button" hint="Opens its tab" onPress={() => pick(c.shelf)} style={[st.chip, { backgroundColor: colors.bg }]} hoverStyle={st.chipHover}>
                <View style={st.chipIcon}>
                  <Icon name={c.icon} size={IconSize.inline} color={colors.fg} />
                </View>
                <View style={st.chipText}>
                  <Type role="cardTitle">{String(n)}</Type>
                  <Type role="meta" lines={2}>
                    {label}
                  </Type>
                </View>
              </Tap>
            );
          })}
        </View>
        <View style={st.tabs}>
          <Tabs items={tabsFor(work)} active={shelf} onChange={pick} scroll label={`${subject.name} resources`} />
        </View>
      </View>
      {openedBookId ? (
        <View style={st.bookBanner}>
          <View style={st.bookIcon}>
            <Icon name="book" size={IconSize.standard} color={Maple.white} />
          </View>
          <View style={st.grow}>
            <Type role="meta">OPENED FROM DIGITAL LIBRARY</Type>
            <Type role="cardTitle">{openedBookTitle}</Type>
            <Type role="bodySecondary">{`${openedBookDetail} — explore notes, videos, exercises and projects below or open the reader now.`}</Type>
          </View>
          <View style={st.bookActions}>
            <Button label="Read Book Now" icon="book" size="compact" onPress={() => openResource({ kind: 'item', id: openedBookId })} />
            <Button label="Dismiss" variant="secondary" size="compact" onPress={() => router.setParams({ book: undefined, bookTitle: undefined })} />
          </View>
        </View>
      ) : null}
      <View style={[st.panel, st.shelf]}>
        {page.isPending ? <Loading label="Loading the subject" /> : null}
        {page.isError ? (
          <View style={st.grow}>
            <ErrorText message={page.error.message} />
            <View style={st.row}>
              <Button label="Try again" variant="secondary" size="compact" onPress={() => void page.refetch()} />
            </View>
          </View>
        ) : null}
        {page.data ? <Shelf shelf={shelf} page={page.data} papers={{ papers: mine, pending: papers.pending, error: papers.error }} progress={progress} topic={parseTopic(params.topic, page.data.topics)} exercise={parseExercise(params.exercise, exercises)} activity={parseActivity(params.activity, activities)} practical={parseActivity(params.practical, practicals)} project={parseProject(params.project, projects)} curriculum={curriculum} /> : null}
      </View>
    </View>
  );
}

/** The subject's badge beside its name, as the reference draws it at 1440 wide. */
const BADGE = 54;

const st = StyleSheet.create({
  stack: { gap: Space.xs },
  panel: { backgroundColor: Maple.white, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.panel, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.md, paddingVertical: Space.sm, paddingHorizontal: Space.lg, backgroundColor: Maple.blueSoft },
  badge: { width: BADGE, height: BADGE, borderRadius: Radii.card, backgroundColor: Maple.blue, alignItems: 'center', justifyContent: 'center' },
  grow: { flex: 1, minWidth: 200, gap: Space.xxs },
  row: { flexDirection: 'row' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs, paddingTop: Space.sm, paddingHorizontal: Space.md },
  chip: { flexGrow: 1, flexBasis: 112, flexDirection: 'row', alignItems: 'center', gap: Space.xxs, paddingVertical: Space.xxs, paddingHorizontal: Space.xs, borderRadius: Radii.card },
  chipIcon: { width: Space.xl, height: Space.xl, borderRadius: Radii.control, backgroundColor: Maple.white, alignItems: 'center', justifyContent: 'center' },
  chipText: { flex: 1, minWidth: 0 },
  chipHover: { opacity: 0.85 },
  tabs: { paddingHorizontal: Space.md, paddingTop: Space.xs },
  bookBanner: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.md, padding: Space.md, backgroundColor: Maple.blueSoft, borderWidth: 1, borderColor: Maple.blueLine, borderRadius: Radii.panel },
  bookIcon: { width: Space.xxl, height: Space.xxl, borderRadius: Radii.card, backgroundColor: Maple.blue, alignItems: 'center', justifyContent: 'center' },
  bookActions: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  shelf: { padding: Space.lg, gap: Space.md },
});
