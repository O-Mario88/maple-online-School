/** School admin › Academic Structure in real builds: the page (StructureViews) on the Go API, for the school's leaders. */
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';

import { Button, EmptyState, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import { attempt, FAILED, useAdminPerson } from '@/features/school/exams/live';
import { api } from '@/lib/api/client';
import { useFreshInFront } from '@/lib/api/fresh-in-front';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { leaderSchools, type SchoolRef } from '@/lib/roles';
import { toast } from '@/lib/toast';

import { useAskedStep } from './asked-step';
import { useLiveLeadership } from './LiveLeadership';
import { PromotionDoors } from './PromotionDoors';
import { importedLine, type Structure, type StructureLive, type Writes } from './structure';
import { STRUCTURE_TITLE, StructureBody, StructureFrame, structureSubtitle } from './StructureViews';
import type { YearMove } from './year-move';

const BASE = '/api/v1/schools/{school}/academic-structure' as const;

type Sent = Promise<{ error?: unknown; response: Response }>;
type Send<K extends keyof Writes> = (school: number, id: number, body: Writes[K]) => Sent;

/** Each form's call: a new one is posted, a change patches the one with its id, and a subject's row is put whole. */
const SEND: { [K in keyof Writes]: Send<K> } = {
  campus: (school, id, body) =>
    id ? api.PATCH(`${BASE}/campuses/{id}/`, { params: { path: { school, id } }, body }) : api.POST(`${BASE}/campuses/`, { params: { path: { school } }, body }),
  year: (school, id, body) =>
    id ? api.PATCH(`${BASE}/years/{id}/`, { params: { path: { school, id } }, body }) : api.POST(`${BASE}/years/`, { params: { path: { school } }, body }),
  term: (school, id, body) =>
    id ? api.PATCH(`${BASE}/terms/{id}/`, { params: { path: { school, id } }, body }) : api.POST(`${BASE}/terms/`, { params: { path: { school } }, body }),
  stream: (school, id, body) =>
    id ? api.PATCH(`${BASE}/streams/{id}/`, { params: { path: { school, id } }, body }) : api.POST(`${BASE}/streams/`, { params: { path: { school } }, body }),
  // A class keeps its stream and subject; only its teacher changes.
  subjectClass: (school, id, body) =>
    id ? api.PATCH(`${BASE}/subject-classes/{id}/`, { params: { path: { school, id } }, body: { teacher_id: body.teacher_id } }) : api.POST(`${BASE}/subject-classes/`, { params: { path: { school } }, body }),
  scale: (school, id, body) =>
    id ? api.PATCH(`${BASE}/scales/{id}/`, { params: { path: { school, id } }, body }) : api.POST(`${BASE}/scales/`, { params: { path: { school } }, body }),
  framework: (school, id, body) =>
    id ? api.PATCH(`${BASE}/frameworks/{id}/`, { params: { path: { school, id } }, body }) : api.POST(`${BASE}/frameworks/`, { params: { path: { school } }, body }),
  subject: (school, id, body) => api.PUT(`${BASE}/subjects/{id}/`, { params: { path: { school, id } }, body }),
};

async function loadStructure(school: number, year: number): Promise<Structure> {
  const { data, error } = await api.GET(`${BASE}/`, { params: { path: { school }, query: year ? { year } : {} } });
  if (error || !data) throw new Error(error?.detail ?? FAILED);
  return data;
}

/** The learners still to move up from the year that is over. */
async function loadYearMove(school: number): Promise<YearMove> {
  const { data, error } = await api.GET('/api/v1/schools/{school}/year-move/', { params: { path: { school } } });
  if (error || !data) throw new Error(error?.detail ?? FAILED);
  return data;
}

/** A stream's learners by name. The API answers only its class teacher and the school's leaders. */
async function loadRoster(stream: number): Promise<readonly string[]> {
  const { data, error } = await api.GET('/api/v1/classes/{id}/roster/', { params: { path: { id: stream } } });
  if (error || !data) throw new Error(error?.detail ?? 'Could not load the class list.');
  return data.students.map((x) => x.student_name).sort((a, b) => a.localeCompare(b));
}

function useExport(school: number, year: number) {
  const [exporting, setExporting] = useState(false);
  const run = useCallback(async () => {
    setExporting(true);
    try {
      const { data, error } = await api.GET(`${BASE}/export/`, { params: { path: { school }, query: year ? { year } : {} }, parseAs: 'text' });
      if (error || typeof data !== 'string') throw new Error((error as { detail?: string } | undefined)?.detail ?? FAILED);
      await saveCsv('academic-structure.csv', data);
      toast('Academic structure saved.');
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : FAILED);
    } finally {
      setExporting(false);
    }
  }, [school, year]);
  return { exportSheet: () => void run(), exporting };
}

function SchoolStructure({ school }: { school: SchoolRef }) {
  const { wide } = useShell();
  const me = useAdminPerson(school.id);
  const client = useQueryClient();
  const [asked, done] = useAskedStep();
  const [year, setYear] = useState(0);
  const page = useQuery({ queryKey: ['school', school.id, 'academic-structure', year], queryFn: () => loadStructure(school.id, year), placeholderData: keepPreviousData });
  const exported = useExport(school.id, year);
  const save = useCallback<StructureLive['save']>(
    async (kind, id, body) => {
      const why = await attempt(() => SEND[kind](school.id, id, body));
      if (why) return why;
      // Terms, classes and offerings feed the timetable, rosters, report cards and class spaces too.
      await client.invalidateQueries();
      return null;
    },
    [school.id, client],
  );
  const closing = useCallback<StructureLive['closing']>(
    async (id) => {
      const { data, error } = await api.GET(`${BASE}/terms/{id}/closing/`, { params: { path: { school: school.id, id } } });
      return data ?? error?.detail ?? FAILED;
    },
    [school.id],
  );
  const closeTerm = useCallback<StructureLive['closeTerm']>(
    async (id) => {
      const why = await attempt(() => api.POST(`${BASE}/terms/{id}/close/`, { params: { path: { school: school.id, id } } }));
      if (!why) await client.invalidateQueries();
      return why;
    },
    [school.id, client],
  );
  const waiting = useFreshInFront(useQuery({ queryKey: ['school', school.id, 'year-move'], queryFn: () => loadYearMove(school.id) }));
  const moveUp = useCallback<StructureLive['moveUp']>(
    async (body) => {
      const why = await attempt(() => api.POST('/api/v1/schools/{school}/year-move/', { params: { path: { school: school.id } }, body }));
      await client.invalidateQueries();
      return why;
    },
    [school.id, client],
  );
  const importTemplate = useCallback<StructureLive['importTemplate']>(async () => {
    const { data, error } = await api.POST(`${BASE}/template/`, { params: { path: { school: school.id } } });
    if (error || !data) return error?.detail ?? FAILED;
    await client.invalidateQueries({ queryKey: ['school', school.id, 'academic-structure'] });
    return importedLine(data);
  }, [school.id, client]);
  const { arrange, ...below } = useLiveLeadership(school.id);
  if (page.data && !page.isError) return <StructureBody me={me} s={page.data} live={{ chooseYear: setYear, save, closing, closeTerm, yearMove: waiting.data ?? null, moveUp, importTemplate, roster: loadRoster, arrange, ...exported }} phone={!wide} {...below} promotion={<PromotionDoors school={school.id} s={page.data} />} deciding={asked === 'decide'} onDecided={done} />;
  return (
    <StructureFrame me={me} phone={!wide} place={school.name} subtitle={structureSubtitle('')}>
      {page.isError ? (
        <>
          <ErrorText message={page.error.message} />
          <Button label="Try again" icon="sync" variant="secondary" onPress={() => void page.refetch()} />
        </>
      ) : (
        <Loading label="Loading your school’s academic structure" />
      )}
    </StructureFrame>
  );
}

/** Real builds: the academic structure of the school the person leads. */
export function LiveStructure() {
  const me = useMe();
  const school = me.data ? leaderSchools(me.data.memberships)[0] : undefined;
  if (me.data && !school) {
    return (
      <Screen title={STRUCTURE_TITLE}>
        <EmptyState icon="map" title="For school leaders" body="Your school’s leaders set up its campuses, terms, classes, subjects and grading." />
      </Screen>
    );
  }
  return school ? <SchoolStructure key={school.id} school={school} /> : <Loading label="Loading your schools" />;
}
