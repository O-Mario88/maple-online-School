/** The Lessons page's two lists: each teacher's record, and the lessons themselves with their filters. */
import type { ReactNode } from 'react';
import { type StyleProp, StyleSheet, Text, type TextStyle, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Avatar, Button, Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { type Pick, PickMenu } from '@/features/command/users-growth/PickMenu';
import { Card, Pill } from '@/features/portal/PortalParts';
import { Face } from '@/features/school/kit/AdminKit';

import { type LessonRow, type LessonsPage, type LessonState, NO_FIGURE, STATES, type TeacherRow } from './lessons';
import { CardTitle, type Room } from './LessonsCards';

export interface Filters {
  teacher: number;
  classId: number;
  state: LessonState | '';
}

export const NO_FILTERS: Filters = { teacher: 0, classId: 0, state: '' };
const ALL = '';

/** A named figure in a phone's stacked row. */
function Fact({ label, value, bad }: { label: string; value: string; bad?: boolean }) {
  return (
    <View style={s.fact}>
      <Text style={s.small}>{label}</Text>
      <Text style={[s.cell, bad && s.bad]}>{value}</Text>
    </View>
  );
}

const missedText = (t: TeacherRow) => (t.idle ? NO_FIGURE : String(t.missed));

function Who({ t }: { t: TeacherRow }) {
  return (
    <View style={s.who}>
      {t.photo ? <Face source={{ uri: t.photo }} /> : <Avatar name={t.name} />}
      <View style={s.fill}>
        <Text style={s.name}>{t.name}</Text>
        <Text style={s.small}>{t.idle ? `${t.classes} · No lessons scheduled` : t.classes}</Text>
      </View>
    </View>
  );
}

function TeacherLine({ t, room, chosen, onPick }: { t: TeacherRow; room: Room; chosen: boolean; onPick: () => void }) {
  const button = t.idle ? null : <Button label={chosen ? 'Show everyone' : 'See lessons'} accessibilityHint={`Shows ${chosen ? 'every teacher' : t.name}’s lessons in the list below`} size="compact" variant="secondary" block={room === 'phone'} onPress={onPick} />;
  if (room !== 'wide') {
    return (
      <View style={[s.stacked, s.rule]}>
        <Who t={t} />
        {t.idle ? null : (
          <View style={s.facts}>
            <Fact label="Held" value={t.held} />
            <Fact label="Missed" value={missedText(t)} bad={t.missed > 0} />
            <Fact label="On time" value={t.onTime} />
            <Fact label="Learners" value={t.attendance} />
            <Fact label="Topics taught" value={t.topics} />
          </View>
        )}
        {button ? <View style={room === 'phone' ? undefined : s.beside}>{button}</View> : null}
      </View>
    );
  }
  return (
    <View style={[s.tr, s.rule]}>
      <View style={s.colName}>
        <Who t={t} />
      </View>
      <Text style={[s.cell, s.colFigure]}>{t.held}</Text>
      <Text style={[s.cell, s.colFigure, t.missed > 0 && s.bad]}>{missedText(t)}</Text>
      <Text style={[s.cell, s.colFigure]}>{t.onTime}</Text>
      <Text style={[s.cell, s.colFigure]}>{t.attendance}</Text>
      <Text style={[s.cell, s.colFigure]}>{t.topics}</Text>
      <View style={s.colAction}>{button}</View>
    </View>
  );
}

const Head = ({ children, style }: { children?: ReactNode; style: StyleProp<TextStyle> }) => <Text style={[s.th, style]}>{children}</Text>;

export function TeachersCard({ rows, room, teacher, onTeacher }: { rows: TeacherRow[]; room: Room; teacher: number; onTeacher: (id: number) => void }) {
  return (
    <Card style={s.card}>
      <CardTitle title="Lesson coverage by teacher" line="Lessons held out of those due in these dates. Topics taught count the whole class level so far." />
      <View>
        {room === 'wide' ? (
          <View style={s.tr}>
            <Head style={s.colName}>Teacher</Head>
            <Head style={s.colFigure}>Lessons held</Head>
            <Head style={s.colFigure}>Missed</Head>
            <Head style={s.colFigure}>On time</Head>
            <Head style={s.colFigure}>Learners came</Head>
            <Head style={s.colFigure}>Topics taught</Head>
            <View style={s.colAction} />
          </View>
        ) : null}
        {rows.map((t) => (
          <TeacherLine key={t.id} t={t} room={room} chosen={teacher === t.id} onPick={() => onTeacher(teacher === t.id ? 0 : t.id)} />
        ))}
        {rows.length === 0 ? <Text style={[s.cell, s.none]}>No teacher has a class with learners yet. Add them in Rosters.</Text> : null}
      </View>
    </Card>
  );
}

function Filter({ what, picks, chosen, onPick }: { what: string; picks: readonly Pick[]; chosen: string; onPick: (key: string) => void }) {
  const shown = picks.find((p) => p.key === chosen)?.label ?? picks[0].label;
  return (
    <PickMenu label={`${what}: ${shown}`} picks={picks} chosen={chosen} onPick={onPick}>
      <View style={s.filter}>
        <Text style={s.filterText} numberOfLines={1}>
          {shown}
        </Text>
        <Icon name="chevronDown" size={16} color={Maple.navy} />
      </View>
    </PickMenu>
  );
}

const numbered = (all: string, refs: readonly { id: number; name: string }[]): Pick[] => [{ key: ALL, label: all }, ...refs.map((r) => ({ key: String(r.id), label: r.name }))];
const STATE_PICKS: readonly Pick[] = [{ key: ALL, label: 'Every state' }, ...Object.entries(STATES).map(([key, v]) => ({ key, label: v.label }))];

function LessonLine({ l, room, onOpen }: { l: LessonRow; room: Room; onOpen: () => void }) {
  const pill = <Pill label={l.state.label} tone={l.state.tone} icon={l.state.icon} />;
  const open = <Button label="View" accessibilityHint={`Opens who came to ${l.title}`} size="compact" variant="secondary" block={room === 'phone'} onPress={onOpen} />;
  if (room !== 'wide') {
    return (
      <View style={[s.stacked, s.rule]}>
        <View style={s.lessonTop}>
          <View style={s.fill}>
            <Text style={s.name}>{l.title}</Text>
            <Text style={s.small}>{`${l.className} · ${l.teacher}`}</Text>
            <Text style={s.small}>{l.when}</Text>
          </View>
          <View>{pill}</View>
        </View>
        <View style={s.facts}>
          <Fact label="Teacher" value={l.arrival} bad={l.late} />
          <Fact label="Learners" value={l.learners} />
        </View>
        <View style={room === 'phone' ? undefined : s.beside}>{open}</View>
      </View>
    );
  }
  return (
    <View style={[s.tr, s.rule]}>
      <Text style={[s.cell, s.colWhen]}>{l.when}</Text>
      <View style={s.colName}>
        <Text style={s.name}>{l.title}</Text>
        <Text style={s.small}>{`${l.className} · ${l.teacher}`}</Text>
      </View>
      <View style={s.colState}>{pill}</View>
      <Text style={[s.cell, s.colArrival, l.late && s.bad]}>{l.arrival}</Text>
      <Text style={[s.cell, s.colLearners]}>{l.learners}</Text>
      <View style={s.colAction}>{open}</View>
    </View>
  );
}

function Pages({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  const step = (label: string, icon: 'chevronLeft' | 'chevronRight', to: number) => {
    const off = to < 1 || to > pages;
    return (
      <Tap label={label} onPress={() => onPage(to)} disabled={off} style={[s.pageBtn, off && s.off]} hoverStyle={s.hover}>
        <Icon name={icon} size={18} color={Maple.navy} />
      </Tap>
    );
  };
  return (
    <View style={s.pages}>
      {step('Previous page of lessons', 'chevronLeft', page - 1)}
      <Text style={s.small}>{`Page ${page} of ${pages}`}</Text>
      {step('Next page of lessons', 'chevronRight', page + 1)}
    </View>
  );
}

interface LessonsCardProps {
  page: LessonsPage;
  room: Room;
  teachers: readonly { id: number; name: string }[];
  classes: readonly { id: number; name: string }[];
  filters: Filters;
  onFilters: (f: Filters) => void;
  onPage: (p: number) => void;
  onOpen: (lesson: number) => void;
}

export function LessonsCard({ page, room, teachers, classes, filters, onFilters, onPage, onOpen }: LessonsCardProps) {
  const key = (id: number) => (id ? String(id) : ALL);
  const filtered = filters.teacher > 0 || filters.classId > 0 || filters.state !== '';
  return (
    <Card style={s.card}>
      <View style={[s.head, room !== 'wide' && s.headStacked]}>
        <CardTitle title="Lessons" line={page.count === 1 ? '1 lesson' : `${page.count} lessons`} />
        <View style={s.filters}>
          <Filter what="Teacher" picks={numbered('Every teacher', teachers)} chosen={key(filters.teacher)} onPick={(k) => onFilters({ ...filters, teacher: Number(k) })} />
          <Filter what="Class" picks={numbered('Every class', classes)} chosen={key(filters.classId)} onPick={(k) => onFilters({ ...filters, classId: Number(k) })} />
          <Filter what="State" picks={STATE_PICKS} chosen={filters.state} onPick={(k) => onFilters({ ...filters, state: k as Filters['state'] })} />
        </View>
      </View>
      <View>
        {room === 'wide' && page.lessons.length > 0 ? (
          <View style={s.tr}>
            <Head style={s.colWhen}>When</Head>
            <Head style={s.colName}>Lesson</Head>
            <Head style={s.colState}>State</Head>
            <Head style={s.colArrival}>Teacher came</Head>
            <Head style={s.colLearners}>Learners came</Head>
            <View style={s.colAction} />
          </View>
        ) : null}
        {page.lessons.map((l) => (
          <LessonLine key={l.id} l={l} room={room} onOpen={() => onOpen(l.id)} />
        ))}
        {page.lessons.length === 0 ? (
          <View style={s.empty}>
            <Text style={[s.cell, s.none]}>{filtered ? 'No lesson matches these filters.' : 'No live lessons are scheduled in these dates. Teachers schedule them in their calendar.'}</Text>
            {filtered ? <Button label="Clear filters" size="compact" variant="secondary" onPress={() => onFilters(NO_FILTERS)} /> : null}
          </View>
        ) : null}
      </View>
      {page.pages > 1 ? <Pages page={page.page} pages={page.pages} onPage={onPage} /> : null}
    </Card>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  card: { padding: Space.lg, gap: Space.md },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.md },
  headStacked: { flexDirection: 'column', alignItems: 'stretch' },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  filter: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 44, maxWidth: 220, paddingHorizontal: Space.md, borderWidth: 1, borderColor: Maple.borderStrong, borderRadius: Radii.control, backgroundColor: Maple.surface },
  filterText: { ...TypeScale.label, color: Maple.navy, flexShrink: 1 },
  tr: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 56, paddingVertical: Space.sm },
  rule: { borderTopWidth: 1, borderTopColor: Maple.border },
  th: { ...TypeScale.label, color: Maple.navy },
  who: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  name: { ...TypeScale.button, color: Maple.navy },
  cell: { ...TypeScale.bodySecondary, color: Maple.navy },
  bad: { color: Maple.errorText },
  small: { ...TypeScale.meta, color: Maple.body },
  none: { color: Maple.body },
  empty: { gap: Space.sm, alignItems: 'flex-start', paddingVertical: Space.md },
  colName: { flex: 1.6, minWidth: 0 },
  colFigure: { flex: 0.7, minWidth: 0 },
  colWhen: { width: 140 },
  colState: { width: 176, alignItems: 'flex-start' },
  colArrival: { width: 150 },
  colLearners: { width: 120 },
  colAction: { width: 132, alignItems: 'flex-end' },
  stacked: { gap: Space.sm, paddingVertical: Space.md },
  lessonTop: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm },
  beside: { alignItems: 'flex-start' },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.md },
  fact: { minWidth: 72 },
  pages: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: Space.sm },
  pageBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Maple.borderStrong, borderRadius: Radii.control },
  off: { opacity: 0.4 },
  hover: { backgroundColor: Maple.blueSoft },
});
