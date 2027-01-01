/**
 * School admin › Timetable in real builds: the design's own page (TimetableDesk on a desk, TimetablePhone on a phone, each
 * in the school-admin frame) on the school's timetable from the Go API. The terms, classes, school day, the class's
 * week, what is left to schedule, the double bookings, the teachers free to cover and their photos are the API's; the
 * pickers and week arrows ask the API; Add Class, Edit, Delete, Duplicate, Schedule, Auto-Schedule, Resolve, Assign
 * and the settings (the school day's periods) send to it, which refuses anything that collides. While the page loads,
 * or when it doesn't, the frame stays and says so.
 */
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, EmptyState, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import { type Admin, type Picked, TimetableDesk, type TimetableLive, TimetablePhone } from '@/features/school/admin/TimetableViews';
import { AdminDesk, AdminPhone, PageHead } from '@/features/school/kit/AdminKit';
import { useSchoolTimetable, useSubstitutes, useTimetableActions, type WeekQuery } from '@/features/school/timetable/timetable-api';
import {
  conflictFromApi,
  daysFromWeek,
  dayToOpen,
  gradeName,
  nameOf,
  rangeOfWeek,
  shiftWeek,
  shortClass,
  slotsFromApi,
  span,
  SUBJECT_TONE,
  substituteFromApi,
  substitutesNote,
  termParts,
  thisMonday,
  unscheduledFromApi,
  WEEK_NAMES,
  weekName,
} from '@/features/school/timetable/timetable-data';
import { LessonSheet, type LessonTarget, PeriodsSheet } from '@/features/school/timetable/TimetableSheets';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { useUnreadCount } from '@/lib/inbox/queries';
import { leaderSchools, type SchoolRef } from '@/lib/roles';
import { adminMe } from '@/lib/school/admin-me';
import { toast } from '@/lib/toast';

const TITLE = 'Timetable';
const SEARCH = 'Search students, teachers, classes, or reports...';
const VIEWS = ['Weekly View', 'List View', 'Teacher View', 'Room View'];
const CAMPUS = 'Main Campus';
const DOW = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const FIRST: Picked = { slot: 0, day: 0 };

const absolute = (url: string) => (url.startsWith('/') ? API_URL.replace(/\/+$/, '') + url : url);
const unique = (xs: readonly string[]) => [...new Set(xs)];

function Timetable({ school }: { school: SchoolRef }) {
  const { wide } = useShell();
  const me = useMe();
  const unread = useUnreadCount();
  const act = useTimetableActions(school.id);
  const [query, setQuery] = useState<WeekQuery>({});
  const [picked, setPicked] = useState<Picked>(FIRST);
  const [open, setOpen] = useState<{ kind: 'lesson'; target: LessonTarget } | { kind: 'periods' } | null>(null);
  const page = useSchoolTimetable(school.id, query);
  const p = page.data;
  const grid = useMemo(() => (p ? slotsFromApi(p.periods, p.lessons) : null), [p]);
  const pickedId = grid?.ids[picked.slot]?.[picked.day] ?? null;
  const pickedDate = p?.week.days[picked.day]?.date ?? '';
  const subs = useSubstitutes(school.id, pickedId, pickedDate);
  const person = useMemo(() => (me.data ? adminMe(me.data, school.id, unread.data ?? 0) : { name: '', role: '', initial: '', notifications: 0 }), [me.data, school.id, unread.data]);

  const view = useMemo(() => {
    if (!p || !grid || !p.class) return null;
    const cls = p.class;
    const lessonAt = (at: Picked) => {
      const id = grid.ids[at.slot]?.[at.day];
      return id ? p.lessons.find((l) => l.id === id) : undefined;
    };
    /** The start of the school day's row, when it is a lesson period. */
    const periodAt = (slot: number) => (p.periods[slot] && !p.periods[slot].label ? p.periods[slot].start : undefined);
    const go = (change: WeekQuery) => {
      if (change.class !== undefined && change.class !== cls.id) setPicked(FIRST);
      setQuery((q) => ({ ...q, ...change }));
    };
    const terms = p.terms.map((t) => ({ ...t, ...termParts(t) }));
    const current = terms.find((t) => t.id === p.term?.id);
    const years = unique(terms.map((t) => t.year)).sort().reverse();
    const inSection = p.classes.filter((c) => c.section === cls.section);
    const inGrade = inSection.filter((c) => c.grade === cls.grade);
    const today = thisMonday(new Date());
    const photos = p.photos ?? {};

    const timetable: Admin['timetable'] = {
      range: rangeOfWeek(p.week),
      days: daysFromWeek(p.week),
      views: VIEWS,
      sections: unique(p.classes.map((c) => c.section)),
      grades: unique(inSection.map((c) => gradeName(c.grade))),
      classes: inGrade.map((c) => c.name),
      slots: grid.slots,
      unscheduled: p.unscheduled.map((u) => unscheduledFromApi(u, cls.name)),
      conflicts: p.conflicts.map(conflictFromApi),
      substitutes: (subs.data ?? []).map((s) => substituteFromApi(s, picked.day)),
      faces: Object.fromEntries(p.teachers.filter((t) => photos[String(t.id)]).map((t) => [t.name, { uri: absolute(photos[String(t.id)]) }])),
      rooms: ['All Rooms', ...p.rooms.map((r) => r.name)],
    };
    const said = (r: { error?: string }, ok: string) => toast(r.error ?? ok);

    const live: TimetableLive = {
      choices: {
        year: [
          current?.year ?? years[0] ?? '',
          (y) => go({ term: (terms.find((t) => t.year === y && t.active) ?? terms.find((t) => t.year === y))?.id }),
          years,
        ],
        term: [current?.term ?? '', (n) => go({ term: terms.find((t) => t.year === current?.year && t.term === n)?.id }), terms.filter((t) => t.year === current?.year).map((t) => t.term)],
        campus: [CAMPUS, () => toast('Your school has one campus on Maple.'), [CAMPUS]],
        section: [cls.section, (s) => go({ class: p.classes.find((c) => c.section === s)?.id }), timetable.sections],
        grade: [gradeName(cls.grade), (g) => go({ class: inSection.find((c) => gradeName(c.grade) === g)?.id }), timetable.grades],
        cls: [cls.name, (n) => go({ class: p.classes.find((c) => c.name === n)?.id }), timetable.classes],
      },
      week: [weekName(p.week.start, today), (n) => go({ week: shiftWeek(today, WEEK_NAMES[n] ?? 0) }), Object.keys(WEEK_NAMES)],
      opensOn: dayToOpen(p.week, new Date()),
      picked: [picked, setPicked],
      substitutesNote: substitutesNote({ picked: pickedId !== null, loading: subs.isPending, error: subs.error, found: subs.data?.length ?? 0 }),
      prevWeek: () => go({ week: shiftWeek(p.week.start, -1) }),
      nextWeek: () => go({ week: shiftWeek(p.week.start, 1) }),
      remove: (at) => {
        const l = lessonAt(at);
        if (!l) return toast('That period is already free.');
        void act.remove(l.id).then((r) => said(r, `${nameOf(l)} removed from ${DOW[l.day].slice(0, 3)} ${span(l.start, l.end)}. The slot is now free.`));
      },
      schedule: (label) => {
        const u = p.unscheduled.find((x) => (x.label || x.subject?.name) === label);
        if (!u) return;
        void act
          .schedule({ class: cls.id, term: p.term?.id, subject: u.subject?.id, label: u.subject ? undefined : u.label })
          .then((r) => said(r, r.data ? `${label} placed on ${DOW[r.data.day]} ${span(r.data.start, r.data.end)}, with no teacher, room or class collisions.` : ''));
      },
      autoSchedule: () => {
        if (!p.unscheduled.length) return toast('Everything is scheduled. No collisions found.');
        void act.autoSchedule({ class: cls.id, term: p.term?.id }).then((r) => {
          if (!r.data) return said(r, '');
          const { placed, left } = r.data;
          toast(`Auto-scheduled ${placed} ${placed === 1 ? 'lesson' : 'lessons'}. Checked against teachers, rooms and classes: 0 collisions.${left ? ` ${left} could not fit; free a period or set the school day in settings.` : ''}`);
        });
      },
      resolve: (i) => {
        const c = p.conflicts[i];
        if (!c) return;
        void act.resolve(c.lesson.id).then((r) =>
          said(r, r.data ? `Moved ${shortClass(r.data.class.name)} ${nameOf(r.data)} to ${DOW[r.data.day].slice(0, 3)} ${span(r.data.start, r.data.end)}${r.data.room ? ` in ${r.data.room.name}` : ''}. No collisions remain.` : ''),
        );
      },
      assign: (name) => {
        const l = pickedId ? p.lessons.find((x) => x.id === pickedId) : undefined;
        const who = subs.data?.find((s) => s.teacher.name === name);
        if (!l || !who) return toast('Pick a lesson first, then find a substitute for it.');
        void act.cover(l.id, who.teacher.id, pickedDate).then((r) => said(r, `${name} now covers ${nameOf(l)} on ${DOW[l.day]}. They have been told in their inbox.`));
      },
      edit: (at) => {
        const l = lessonAt(at);
        if (!l) return setOpen({ kind: 'lesson', target: { kind: 'add', day: at.day, start: periodAt(at.slot) } });
        setOpen({ kind: 'lesson', target: { kind: 'edit', lesson: l } });
      },
      duplicate: (at) => {
        const l = lessonAt(at);
        if (!l) return toast('That period is free; there is nothing to copy.');
        void act.duplicate(l.id).then((r) => said(r, r.data ? `Duplicated ${nameOf(l)} into ${DOW[r.data.day]} ${span(r.data.start, r.data.end)}.` : ''));
      },
      add: (day) => {
        const at = day === undefined ? picked : { slot: 0, day };
        setOpen({ kind: 'lesson', target: { kind: 'add', day: at.day, start: lessonAt(at) ? undefined : periodAt(at.slot) } });
      },
      settings: () => setOpen({ kind: 'periods' }),
    };
    const a: Admin = { me: person, timetable, years, terms: live.choices.term[2], campuses: [CAMPUS], SUBJECT_TONE };
    return { a, live };
  }, [p, grid, subs.data, subs.error, subs.isPending, picked, pickedId, pickedDate, act, person]);

  if (view && p?.class) {
    const Page = wide ? TimetableDesk : TimetablePhone;
    const close = () => setOpen(null);
    return (
      <>
        <Page a={view.a} live={view.live} />
        {open?.kind === 'lesson' ? (
          <LessonSheet
            key={JSON.stringify(open.target)}
            target={open.target}
            cls={p.class}
            term={p.term?.id}
            periods={p.periods}
            subjects={p.subjects}
            teachers={p.teachers}
            rooms={p.rooms}
            act={act}
            onClose={close}
          />
        ) : null}
        {open?.kind === 'periods' ? <PeriodsSheet periods={p.periods} act={act} onClose={close} /> : null}
      </>
    );
  }
  const body = page.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load your school’s timetable." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void page.refetch()} />
    </View>
  ) : p && !p.class ? (
    <EmptyState icon="calendar" title="No classes yet" body="Add your school’s classes in Academics; then build each class’s week here." />
  ) : (
    <Loading label="Loading your school’s timetable" />
  );
  return wide ? (
    <AdminDesk me={person} search={SEARCH} active={TITLE}>
      <PageHead title={TITLE} subtitle="Create and manage your school timetable with zero collisions." />
      {body}
    </AdminDesk>
  ) : (
    <AdminPhone me={person}>
      <PageHead title={TITLE} subtitle="View and manage your school timetable." phone />
      {body}
    </AdminPhone>
  );
}

/** Real builds: the timetable of the school the person leads. */
export function LiveSchoolTimetable() {
  const me = useMe();
  const school = me.data ? leaderSchools(me.data.memberships)[0] : undefined;
  if (me.data && !school) {
    return (
      <Screen title={TITLE}>
        <EmptyState icon="calendar" title="For school leaders" body="Your school’s leaders build its timetable here. Teachers find their lessons in their calendar." />
      </Screen>
    );
  }
  return school ? <Timetable key={school.id} school={school} /> : <Loading label="Loading your schools" />;
}

const styles = StyleSheet.create({
  state: { alignItems: 'flex-start', gap: 12, paddingVertical: 24 },
});
