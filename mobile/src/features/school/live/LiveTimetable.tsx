import { useState } from 'react';

import { Body, Button, Card, Chip, ChipRow, EmptyState, ErrorText, Grid, Loading, Row, Screen, Segmented } from '@/components/ui';
import { useMe } from '@/lib/auth/auth-context';
import { countOf } from '@/lib/plural';
import { coCurricularSchools, leaderSchools, type SchoolRef } from '@/lib/roles';
import { activitiesOnDay, clock12, kindLine, type CoActivity } from '@/lib/school/cocurricular';
import { useCoProgramme } from '@/lib/school/cocurricular-queries';
import { useClasses } from '@/lib/school/queries';
import { useRemoveLesson, useRooms, useSlots, useTerms } from '@/lib/school/timetable-queries';
import { pickTerm, weekDays } from '@/lib/school/timetable-week';
import type { Class, Slot, Term } from '@/lib/school/types';
import { toast } from '@/lib/toast';

import { AddLessonCard, RoomsCard, TermsCard } from './TimetableForms';

/**
 * One day's lessons, then the co-curricular activities that meet that day (N8a), which are set up in Academics and
 * not removed here; removing a lesson asks for a second tap so a slip doesn't delete it.
 */
function DayCard({ name, lessons, activities = [] }: { name: string; lessons: readonly Slot[]; activities?: readonly CoActivity[] }) {
  const remove = useRemoveLesson();
  const [confirming, setConfirming] = useState<number | null>(null);

  const onRemove = async (s: Slot) => {
    if (confirming !== s.id) return setConfirming(s.id);
    const removed = await remove.submit(s.id);
    setConfirming(null);
    if (removed.status === 'done') toast(`Removed ${s.class_title} at ${s.start_time}.`);
    if (removed.status === 'failed') toast(removed.error.message);
  };

  return (
    <Card title={name} subtitle={countOf(lessons.length, 'lesson')} icon="calendar">
      {lessons.length === 0 ? <Body muted>No lessons.</Body> : null}
      {lessons.map((s) => (
        <Row
          key={s.id}
          title={`${s.start_time}–${s.end_time} · ${s.class_title}`}
          detail={[s.teacher_name, s.room_name].filter(Boolean).join(' · ') || undefined}
          badge={
            <Button
              compact
              variant={confirming === s.id ? 'danger' : 'ghost'}
              label={confirming === s.id ? 'Tap again to remove' : 'Remove'}
              busy={remove.busy && confirming === s.id}
              onPress={() => onRemove(s)}
            />
          }
        />
      ))}
      {activities.map((a) => (
        <Row key={`co-${a.id}`} title={`${a.start_time}–${a.end_time} · ${a.name}`} detail={`Co-curricular · ${kindLine(a)} · ${a.patrons.map((p) => p.name).join(', ')}`} />
      ))}
    </Card>
  );
}

function SchoolTimetable({ school }: { school: SchoolRef }) {
  const terms = useTerms();
  const rooms = useRooms();
  const classes = useClasses();
  const schoolTerms: Term[] = (terms.data ?? []).filter((t) => t.institution === school.id);
  const schoolRooms = (rooms.data ?? []).filter((r) => r.institution === school.id);
  const schoolClasses: Class[] = (classes.data ?? []).filter((c) => c.institution === school.id);
  const [termId, setTermId] = useState<number | null>(null);
  const [classId, setClassId] = useState<number | null>(null);
  const term = schoolTerms.find((t) => t.id === termId) ?? pickTerm(schoolTerms);
  const slots = useSlots(term?.id ?? null, classId);
  // The co-curricular programme's activities sit in their day (N8a); only those who run it read it.
  const me = useMe();
  const runsProgramme = coCurricularSchools(me.data?.memberships ?? []).some((s) => s.id === school.id);
  const programme = useCoProgramme(school.id, runsProgramme);

  if (terms.isPending || rooms.isPending || classes.isPending) return <Loading label="Loading the timetable" />;
  const loadError = terms.error ?? rooms.error ?? classes.error;
  if (loadError) return <ErrorText message={loadError.message} />;

  if (!term) {
    return (
      <Grid min={320}>
        <EmptyState icon="calendar" title="Add your first term" body="Every lesson belongs to a term. Add the current one to start the timetable." />
        <TermsCard school={school.id} terms={schoolTerms} />
      </Grid>
    );
  }

  return (
    <>
      {schoolTerms.length > 1 ? (
        <Segmented label="Term" options={schoolTerms.map((t) => ({ value: String(t.id), label: t.name }))} value={String(term.id)} onChange={(v) => setTermId(Number(v))} />
      ) : null}
      {schoolClasses.length > 0 ? (
        <ChipRow>
          <Chip label="Every class" selected={classId === null} onPress={() => setClassId(null)} />
          {schoolClasses.map((c) => (
            <Chip key={c.id} label={c.title} selected={classId === c.id} onPress={() => setClassId(c.id)} />
          ))}
        </ChipRow>
      ) : null}
      {slots.isPending ? <Loading label="Loading lessons" /> : null}
      <ErrorText message={slots.error?.message} />
      {programme.data?.block ? (
        <Body muted>{`${clock12(programme.data.block.start)} to ${clock12(programme.data.block.end)} is kept for co-curricular work. Its activities are set up in Academics › Co-curricular Programme and shown on their days below.`}</Body>
      ) : null}
      {slots.data ? (
        <Grid min={260}>
          {weekDays(slots.data).map((d) => (
            <DayCard key={d.day} name={d.name} lessons={d.lessons} activities={programme.data ? activitiesOnDay(programme.data, d.day) : []} />
          ))}
        </Grid>
      ) : null}
      <Grid min={320}>
        <AddLessonCard key={`${term.id}-${classId}`} term={term} classes={schoolClasses} rooms={schoolRooms} initialClass={classId} />
        <TermsCard school={school.id} terms={schoolTerms} />
        <RoomsCard school={school.id} rooms={schoolRooms} />
      </Grid>
    </>
  );
}

/** The school timetable on the real API: the week by class, lessons added with clash checks, terms and rooms. */
export function LiveTimetable() {
  const me = useMe();
  const schools = me.data ? leaderSchools(me.data.memberships) : [];
  const [schoolId, setSchoolId] = useState<number | null>(null);
  const school = schools.find((s) => s.id === schoolId) ?? schools[0];

  return (
    <Screen width="wide" title="Timetable" subtitle="The week's lessons for every class. A lesson that clashes with a class, teacher or room is refused.">
      {me.isPending ? <Loading label="Loading your schools" /> : null}
      {me.data && !school ? <EmptyState icon="calendar" title="For school leaders" body="Only your school's leaders can change the timetable. Your own lessons are on your home page." /> : null}
      {schools.length > 1 && school ? (
        <Segmented label="School" options={schools.map((s) => ({ value: String(s.id), label: s.name }))} value={String(school.id)} onChange={(v) => setSchoolId(Number(v))} />
      ) : null}
      {school ? <SchoolTimetable key={school.id} school={school} /> : null}
    </Screen>
  );
}
