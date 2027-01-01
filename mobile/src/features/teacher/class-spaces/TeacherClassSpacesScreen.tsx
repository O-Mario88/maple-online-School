/**
 * Redesigned Teacher Classes Hub (/teach/class-spaces), matching the reference design:
 * - Deep Maple navy hero banner with live class stats + New Class CTA
 * - Sub-tab strip: Overview | Classes (N) | Planning | Curriculum | Resources | Reports
 * - "Your teaching overview" 5 pastel KPI tiles + Academic Term filter
 * - "My Classes" 2-column Card View / Table View with Curriculum Coverage bars, 6-digit join code,
 *   Invite share, Plan Lessons / Scheme of Work / Progress / Manage actions
 * - Right rail: Curriculum Planning Hub, This Week's Teaching (live 7-day strip + timeline),
 *   and My Teaching Tasks (live pending work).
 */
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { PageScroll } from '@/components/shell/PageScroll';
import {
  Badge,
  Button,
  EmptyState,
  ErrorText,
  Field,
  Loading,
  Tap,
  Type,
  useShell,
  useStandardPage,
} from '@/components/ui';
import { useOpenTabInView } from '@/components/ui/open-tab-in-view';
import { Sheet } from '@/components/ui/Sheet';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { SchemesOfWork } from '@/features/curriculum/SchemesOfWork';
import { Panel } from '@/features/learner/home/DashboardKit';
import { useWaitingActivityWork } from '@/features/teacher/activities/activities-api';
import { useStaffExercises } from '@/features/teacher/activities/exercises-api';
import { useWaitingTeams } from '@/features/teacher/activities/projects-api';
import { SelectBox } from '@/features/teacher/marking/marking-parts';
import { useTeacherCalendarApi } from '@/features/teacher/calendar/calendar-api';
import { useTeacherHome } from '@/features/teacher/home/home-api';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { usePatronActivities } from '@/lib/school/cocurricular-queries';
import { PAGE_GUTTER, PAGE_MAX_WIDTH } from '@/lib/layout';
import { shareText } from '@/lib/save-text';
import { useMe } from '@/lib/auth/auth-context';
import { schemeToPlan } from '@/lib/curriculum/schemes';
import { useSchemes } from '@/lib/curriculum/schemes-queries';
import { stepChoice } from '@/lib/next-choice';
import { schemeSchools } from '@/lib/roles';
import { toast } from '@/lib/toast';
import type { TeacherCalendar } from '@/mock/teacher-calendar';
import type { ClassSpacesManager } from '@/mock/teacher-class-spaces';
import type { TeacherHome } from '@/mock/teacher-home';

import { ClassCurriculumPanel } from './ClassCurriculumPanel';
import { CoCurricularPanel } from './CoCurricularPanel';
import { CounsellingPanel } from './CounsellingPanel';

import {
  useCreateClassSpace,
  useDeleteClassSpace,
  useTeacherClassSpacesApi,
  useUpdateClassSpace,
} from './class-spaces-api';
import {
  buildWeekStrip,
  classAbout,
  fillPercent,
  filterAndSortSpaces,
  fromApi,
  fromMock,
  inviteShareMessage,
  SORT_LABELS,
  uniqueSubjects,
  uniqueTerms,
  type ClassSpaceItem,
  type ClassSpacesViewModel,
  type JoinMethod,
  type SortMode,
  type SpaceStatus,
  type StatusFilterTab,
  type TeachingTaskItem,
  type WeekScheduleSlot,
  subjectLibrary,
} from './class-spaces-data';

const HUB_TABS = ['overview', 'classes', 'planning', 'curriculum', 'cocurricular', 'counselling', 'resources', 'reports'] as const;
type HubTab = (typeof HUB_TABS)[number];

const SORT_ORDER: readonly SortMode[] = ['recent', 'students', 'coverage', 'name'];

function statusTone(status: SpaceStatus): 'good' | 'warning' | 'neutral' {
  if (status === 'active') return 'good';
  if (status === 'draft') return 'warning';
  return 'neutral';
}

function statusTitle(status: SpaceStatus): string {
  if (status === 'active') return 'Active';
  if (status === 'draft') return 'Draft';
  return 'Archived';
}

function formatTimeRange(startsAt: string, durationMinutes: number): string {
  const start = new Date(startsAt);
  if (Number.isNaN(start.getTime())) return 'Scheduled';
  const end = new Date(start.getTime() + durationMinutes * 60_000);
  const fmt = (d: Date) =>
    d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `${fmt(start)} – ${fmt(end)}`;
}

function formatHourRange(startHour: number, durationHours: number): string {
  const fmt = (h: number) => {
    const whole = Math.floor(h);
    const mins = Math.round((h - whole) * 60);
    const period = whole >= 12 ? 'PM' : 'AM';
    const h12 = whole % 12 || 12;
    return `${h12}:${String(mins).padStart(2, '0')} ${period}`;
  };
  return `${fmt(startHour)} – ${fmt(startHour + durationHours)}`;
}

function dayIndexOfISO(iso: string): number {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 0;
  return (d.getDay() + 6) % 7;
}

async function copyOrShare(text: string, copiedLabel: string) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      toast(copiedLabel);
      return;
    } catch {
      // Fall through to shareText below.
    }
  }
  await shareText(text);
}

export function LiveTeacherClassSpacesScreen() {
  const query = useTeacherClassSpacesApi();
  const calendar = useTeacherCalendarApi();
  const home = useTeacherHome();
  const waitingActivities = useWaitingActivityWork();
  const waitingTeams = useWaitingTeams();
  const staffExercises = useStaffExercises();
  const createSpace = useCreateClassSpace();
  const updateSpace = useUpdateClassSpace();
  const deleteSpace = useDeleteClassSpace();

  const weekData = useMemo(() => {
    const strip = buildWeekStrip(calendar.data?.week_start);
    const slots: WeekScheduleSlot[] = (calendar.data?.events ?? []).map((ev) => ({
      id: ev.id,
      dayIndex: dayIndexOfISO(ev.starts_at),
      timeRange: formatTimeRange(ev.starts_at, ev.duration_minutes),
      title: ev.title,
    }));
    const todayIdx = calendar.data?.today ? dayIndexOfISO(`${calendar.data.today}T12:00:00`) : (new Date().getDay() + 6) % 7;
    return { strip, slots, todayIdx };
  }, [calendar.data]);

  const { pendingCount, tasks } = useMemo(() => {
    const items: TeachingTaskItem[] = [];
    const ungraded = home.data?.ungraded.count ?? 0;
    if (ungraded > 0) {
      items.push({
        id: 'task-mark',
        title: `Mark ${ungraded} assignment submission${ungraded === 1 ? '' : 's'}`,
        badge: 'Today',
        tone: 'danger',
        href: '/teach/grading',
      });
    }
    const tomorrow = home.data?.tomorrow_lesson;
    if (tomorrow) {
      items.push({
        id: 'task-prep',
        title: `Prepare lesson: ${tomorrow.title}`,
        badge: 'Tomorrow',
        tone: 'warning',
        href: '/teach/studio',
      });
    }
    const aoiCount = waitingActivities.data?.length ?? 0;
    if (aoiCount > 0) {
      items.push({
        id: 'task-aoi',
        title: `Mark ${aoiCount} Activity of Integration attempt${aoiCount === 1 ? '' : 's'}`,
        badge: 'CBC',
        tone: 'warning',
        href: '/teach/assignments?tab=activities',
      });
    }
    const projCount = waitingTeams.data?.length ?? 0;
    if (projCount > 0) {
      items.push({
        id: 'task-proj',
        title: `Review ${projCount} Project Work team${projCount === 1 ? '' : 's'}`,
        badge: 'CBC',
        tone: 'info',
        href: '/teach/assignments?tab=projects',
      });
    }
    const gapCount = (staffExercises.data ?? []).reduce((n, e) => n + e.gaps, 0);
    if (gapCount > 0) {
      items.push({
        id: 'task-gaps',
        title: `Address ${gapCount} learner exercise gap${gapCount === 1 ? '' : 's'}`,
        badge: 'Gap',
        tone: 'danger',
        href: '/teach/assignments?tab=exercises',
      });
    }
    const flaggedCount = home.data?.flagged.length ?? 0;
    if (flaggedCount > 0) {
      items.push({
        id: 'task-flagged',
        title: `Follow up with ${flaggedCount} learner${flaggedCount === 1 ? '' : 's'} needing support`,
        badge: 'This week',
        tone: 'info',
        href: '/teach/learners',
      });
    }
    if (items.length < 3) {
      items.push({
        id: 'task-scheme',
        title: 'Update term scheme of work',
        badge: 'This week',
        tone: 'info',
        href: '/curriculum',
      });
    }
    return {
      pendingCount: Math.max(ungraded + aoiCount + projCount + flaggedCount, items.length),
      tasks: items.slice(0, 5),
    };
  }, [home.data, waitingActivities.data, waitingTeams.data, staffExercises.data]);

  if (query.isPending && !query.data) {
    return (
      <PageScroll style={styles.scroll} contentContainerStyle={styles.container}>
        <Loading label="Loading your classes" />
      </PageScroll>
    );
  }

  if (query.isError && !query.data) {
    return (
      <PageScroll style={styles.scroll} contentContainerStyle={styles.container}>
        <Panel>
          <ErrorText message={query.error.message} />
          <View style={styles.retryRow}>
            <Button label="Try again" onPress={() => void query.refetch()} />
          </View>
        </Panel>
      </PageScroll>
    );
  }

  const vm = fromApi(query.data);

  return (
    <TeacherClassesHub
      vm={vm}
      liveMode
      weekLabel={weekData.strip.label}
      weekDays={weekData.strip.days}
      initialDay={weekData.todayIdx}
      weekSlots={weekData.slots}
      pendingTasksCount={pendingCount}
      tasks={tasks}
      busy={createSpace.isPending || updateSpace.isPending || deleteSpace.isPending}
      onCreate={async (input) => {
        const created = await createSpace.mutateAsync(input);
        toast(`Created "${created.title}" · Join code ${created.join_code}`);
      }}
      onUpdate={async (id, body) => {
        const updated = await updateSpace.mutateAsync({ id, body });
        return updated.join_code;
      }}
      onDelete={async (id) => {
        await deleteSpace.mutateAsync(id);
        toast('Class space deleted.');
      }}
    />
  );
}

export function SampleTeacherClassSpacesScreen({
  c,
  cal,
  home,
}: {
  c: ClassSpacesManager;
  cal: TeacherCalendar;
  home: TeacherHome;
}) {
  const base = useMemo(() => fromMock(c), [c]);
  const [spaces, setSpaces] = useState<ClassSpaceItem[]>([...base.spaces]);

  const vm = useMemo<ClassSpacesViewModel>(() => {
    let active = 0;
    let draft = 0;
    let archived = 0;
    let totalStudents = 0;
    let covSum = 0;
    const subSet = new Set<string>();
    for (const sp of spaces) {
      if (sp.status === 'active') {
        active++;
        totalStudents += sp.studentsCount;
        covSum += sp.curriculumCoverage;
        subSet.add(sp.subject.toLowerCase());
      } else if (sp.status === 'draft') {
        draft++;
      } else {
        archived++;
      }
    }
    return {
      counts: {
        active,
        draft,
        archived,
        totalStudents,
        subjectsCount: subSet.size,
        avgCoverage: active > 0 ? Math.round(covSum / active) : 0,
      },
      spaces,
      box: base.box,
      referralUrl: base.referralUrl,
    };
  }, [base.box, base.referralUrl, spaces]);

  const weekStrip = useMemo(() => buildWeekStrip(), []);
  const weekSlots = useMemo<WeekScheduleSlot[]>(
    () =>
      cal.events.map((ev) => ({
        id: ev.id,
        dayIndex: ev.day,
        timeRange: formatHourRange(ev.start, ev.duration),
        title: ev.title,
      })),
    [cal.events],
  );

  const tasks = useMemo<TeachingTaskItem[]>(
    () => [
      {
        id: 't1',
        title: `Mark ${home.ungraded.count} assignment submissions`,
        badge: 'Today',
        tone: 'danger',
        href: '/teach/grading',
      },
      {
        id: 't2',
        title: 'Prepare lesson: Trigonometry (S.2)',
        badge: 'Tomorrow',
        tone: 'warning',
        href: '/teach/studio',
      },
      {
        id: 't3',
        title: 'Update scheme of work (Science)',
        badge: 'This week',
        tone: 'info',
        href: '/curriculum',
      },
    ],
    [home.ungraded.count],
  );

  return (
    <TeacherClassesHub
      vm={vm}
      weekLabel={weekStrip.label}
      weekDays={weekStrip.days}
      initialDay={0}
      weekSlots={weekSlots}
      pendingTasksCount={home.ungraded.count + home.followUps}
      tasks={tasks}
      busy={false}
      onCreate={async (input) => {
        const code = `${Math.floor(100 + Math.random() * 899)} ${Math.floor(100 + Math.random() * 899)}`;
        const next: ClassSpaceItem = {
          id: Date.now(),
          title: input.title,
          gradeLevel: input.grade_level ?? 'O-Level',
          subject: input.subject ?? 'Mathematics',
          termTitle: input.term_title ?? 'Term 3 (2026)',
          termDates: input.term_dates ?? '1 Oct – 20 Dec',
          capacity: input.capacity ?? 50,
          studentsCount: 0,
          curriculumCoverage: 0,
          joinMethod: input.join_method ?? 'code',
          joinCode: code,
          joinUrl: `https://maple.school/join/${code.replace(' ', '')}`,
          status: input.status ?? 'active',
          thumb: base.spaces[0]?.thumb ?? null,
          updatedAt: new Date().toISOString(),
        };
        setSpaces((prev) => [next, ...prev]);
        toast(`Created "${next.title}" · Join code ${code}`);
      }}
      onUpdate={async (id, body) => {
        let nextCode = '';
        setSpaces((prev) =>
          prev.map((sp) => {
            if (sp.id !== id) return sp;
            const code = body.regenerate_code
              ? `${Math.floor(100 + Math.random() * 899)} ${Math.floor(100 + Math.random() * 899)}`
              : sp.joinCode;
            nextCode = code;
            return {
              ...sp,
              title: body.title ?? sp.title,
              gradeLevel: body.grade_level ?? sp.gradeLevel,
              subject: body.subject ?? sp.subject,
              termTitle: body.term_title ?? sp.termTitle,
              termDates: body.term_dates ?? sp.termDates,
              capacity: body.capacity ?? sp.capacity,
              curriculumCoverage: body.curriculum_coverage ?? sp.curriculumCoverage,
              joinMethod: body.join_method ?? sp.joinMethod,
              status: body.status ?? sp.status,
              joinCode: code,
              joinUrl: `https://maple.school/join/${code.replace(' ', '')}`,
              updatedAt: new Date().toISOString(),
            };
          }),
        );
        return nextCode;
      }}
      onDelete={async (id) => {
        setSpaces((prev) => prev.filter((sp) => sp.id !== id));
        toast('Class space deleted.');
      }}
    />
  );
}

/** Opens the term marks of the school's class, whether it is listed itself or by the space made on it. */
function MarksButton({ item }: { readonly item: ClassSpaceItem }) {
  const { marksClass } = item;
  if (marksClass === undefined) return null;
  return <Button label="Marks" variant="secondary" compact onPress={() => router.push(`/marks/${marksClass}` as Href)} />;
}

/** Picks a class space of no school class. */
const NO_CLASS = 'none';

interface HubProps {
  vm: ClassSpacesViewModel;
  liveMode?: boolean;
  weekLabel: string;
  weekDays: readonly { dayIndex: number; short: string; dateNum: number }[];
  initialDay: number;
  weekSlots: readonly WeekScheduleSlot[];
  pendingTasksCount: number;
  tasks: readonly TeachingTaskItem[];
  busy: boolean;
  onCreate: (input: {
    title: string;
    grade_level?: string;
    subject?: string;
    term_title?: string;
    term_dates?: string;
    capacity?: number;
    join_method?: JoinMethod;
    status?: SpaceStatus;
    class_id?: number;
  }) => Promise<void>;
  onUpdate: (
    id: number,
    body: {
      title?: string;
      grade_level?: string;
      subject?: string;
      term_title?: string;
      term_dates?: string;
      capacity?: number;
      curriculum_coverage?: number;
      join_method?: JoinMethod;
      status?: SpaceStatus;
      regenerate_code?: boolean;
    },
  ) => Promise<string>;
  onDelete: (id: number) => Promise<void>;
}

function TeacherClassesHub({
  vm,
  liveMode = false,
  weekLabel,
  weekDays,
  initialDay,
  weekSlots,
  pendingTasksCount,
  tasks,
  busy,
  onCreate,
  onUpdate,
  onDelete,
}: HubProps) {
  const page = useStandardPage();
  const { wide } = useShell();

  // A notice names the tab it is about.
  const { tab: asked } = useLocalSearchParams<{ tab?: string }>();
  const [hubTab, setHubTab] = useState<HubTab>(HUB_TABS.find((t) => t === asked) ?? 'overview');
  const [strip, placed] = useOpenTabInView(hubTab);
  const patronOf = usePatronActivities(liveMode).data?.length ?? 0;
  const me = useMe();
  const schemes = useSchemes(liveMode && schemeSchools(me.data?.memberships ?? []).length > 0);
  const [startingScheme, setStartingScheme] = useState(false);
  const [statusTab, setStatusTab] = useState<StatusFilterTab>('all');
  const [query, setQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('All Subjects');
  const [termFilter, setTermFilter] = useState('All Terms');
  const [sortMode, setSortMode] = useState<SortMode>('recent');
  const [viewMode, setViewMode] = useState<'card' | 'table'>('card');
  const [selectedDay, setSelectedDay] = useState<number>(initialDay);

  // Create Class Sheet
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  // Null until the teacher picks: the box starts on the first of what it offers.
  const [pickedClass, setPickedClass] = useState<string | null>(null);
  const [pickedGrade, setNewGrade] = useState<string | null>(null);
  const [pickedSubject, setNewSubject] = useState<string | null>(null);
  const newGrade = pickedGrade ?? vm.box.grades[0] ?? '';
  const newSubject = pickedSubject ?? vm.box.subjects[0] ?? '';
  const newClass = pickedClass === NO_CLASS ? undefined : (vm.box.classes.find((c) => String(c.id) === pickedClass) ?? vm.box.classes[0]);
  const [newTermIdx, setNewTermIdx] = useState(0);
  const [newCapacity, setNewCapacity] = useState(50);
  const [newJoinMethod, setNewJoinMethod] = useState<JoinMethod>('code');
  const [createError, setCreateError] = useState<string | null>(null);

  // Manage Class Sheet
  const [editing, setEditing] = useState<ClassSpaceItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editGrade, setEditGrade] = useState('');
  const [editSubject, setEditSubject] = useState('');
  const [editCapacity, setEditCapacity] = useState('50');
  const [editCoverage, setEditCoverage] = useState('0');
  const [editError, setEditError] = useState<string | null>(null);

  const terms = useMemo(() => uniqueTerms(vm.spaces), [vm.spaces]);
  const subjects = useMemo(() => uniqueSubjects(vm.spaces), [vm.spaces]);
  const filtered = useMemo(
    () => filterAndSortSpaces(vm.spaces, statusTab, query, subjectFilter, termFilter, sortMode),
    [vm.spaces, statusTab, query, subjectFilter, termFilter, sortMode],
  );
  const cardRows = useMemo(() => {
    const pairs: [ClassSpaceItem, ClassSpaceItem | null][] = [];
    for (let i = 0; i < filtered.length; i += 2) {
      pairs.push([filtered[i], filtered[i + 1] ?? null]);
    }
    return pairs;
  }, [filtered]);
  const daySlots = useMemo(
    () => weekSlots.filter((s) => s.dayIndex === selectedDay).slice(0, 4),
    [selectedDay, weekSlots],
  );

  const heroTerm = termFilter !== 'All Terms' ? termFilter : (vm.box.terms[0]?.label ?? '');
  const totalCount = vm.spaces.length;
  const activeSpaces = useMemo(() => vm.spaces.filter((s) => s.status === 'active'), [vm.spaces]);
  // Coverage is typed for a class space; a school class's comes from its lessons, in the panel above the list.
  const ownSpaces = useMemo(() => vm.spaces.filter((s) => !s.schoolClass), [vm.spaces]);

  const cycleTerm = () => stepChoice(termFilter, terms, setTermFilter);
  const cycleSubject = () => stepChoice(subjectFilter, subjects, setSubjectFilter);
  const cycleSort = () => {
    const idx = SORT_ORDER.indexOf(sortMode);
    setSortMode(SORT_ORDER[(idx + 1) % SORT_ORDER.length]);
  };

  function openCreateSheet() {
    setCreateError(null);
    setCreateOpen(true);
  }

  async function submitCreate(status: SpaceStatus) {
    const clean = newTitle.trim();
    if (!clean) {
      setCreateError('Enter a class name (e.g. O-Level Mathematics).');
      return;
    }
    setCreateError(null);
    if (vm.box.needsClass && !newClass) {
      setCreateError('Your school has not given you a class yet. Ask it to, then open a class space for it.');
      return;
    }
    const chosenTerm = vm.box.terms[newTermIdx % vm.box.terms.length];
    try {
      await onCreate({
        title: clean,
        // A school class's space takes its level, subject and term from the class.
        ...(newClass
          ? { class_id: newClass.id }
          : { grade_level: newGrade, subject: newSubject, term_title: chosenTerm.label, term_dates: chosenTerm.dates }),
        capacity: newCapacity,
        join_method: newJoinMethod,
        status,
      });
      setNewTitle('');
      setCreateOpen(false);
    } catch (e) {
      setCreateError(e instanceof Error ? e.message : 'Could not create that class.');
    }
  }

  function openManage(sp: ClassSpaceItem) {
    setEditing(sp);
    setEditTitle(sp.title);
    setEditGrade(sp.gradeLevel);
    setEditSubject(sp.subject);
    setEditCapacity(String(sp.capacity));
    setEditCoverage(String(sp.curriculumCoverage));
    setEditError(null);
  }

  async function saveManage() {
    if (!editing) return;
    const cap = Number(editCapacity);
    const cov = Number(editCoverage);
    if (!editTitle.trim()) {
      setEditError('Enter a class name.');
      return;
    }
    if (!Number.isFinite(cap) || cap < 5 || cap > 500) {
      setEditError('Capacity must be between 5 and 500.');
      return;
    }
    if (!Number.isFinite(cov) || cov < 0 || cov > 100) {
      setEditError('Curriculum coverage must be between 0 and 100%.');
      return;
    }
    setEditError(null);
    try {
      await onUpdate(editing.id, {
        title: editTitle.trim(),
        grade_level: editGrade.trim() || editing.gradeLevel,
        subject: editSubject.trim() || editing.subject,
        capacity: Math.round(cap),
        curriculum_coverage: Math.round(cov),
      });
      setEditing(null);
      toast('Saved class changes.');
    } catch (e) {
      setEditError(e instanceof Error ? e.message : 'Could not save changes.');
    }
  }

  async function changeStatus(sp: ClassSpaceItem, nextStatus: SpaceStatus) {
    try {
      await onUpdate(sp.id, { status: nextStatus });
      setEditing(null);
      toast(`Moved "${sp.title}" to ${statusTitle(nextStatus)}.`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not update status.');
    }
  }

  async function rotateJoinCode(sp: ClassSpaceItem) {
    try {
      const code = await onUpdate(sp.id, { regenerate_code: true });
      setEditing((prev) => (prev ? { ...prev, joinCode: code } : null));
      toast(`New join code for "${sp.title}": ${code}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not rotate join code.');
    }
  }

  async function confirmDelete(sp: ClassSpaceItem) {
    try {
      await onDelete(sp.id);
      setEditing(null);
    } catch (e) {
      setEditError(e instanceof Error ? e.message : 'Could not delete class.');
    }
  }

  // The two shortcuts open the forms they name. A lesson plan belongs to a week of a scheme, so it needs one first.
  const plansSchemes = (schemes.data?.choices.length ?? 0) > 0;
  const startScheme = () => {
    setHubTab('planning');
    setStartingScheme(true);
  };
  const planLesson = () => {
    const scheme = schemeToPlan(schemes.data?.schemes ?? []);
    if (scheme !== null) return router.push(`/curriculum?scheme=${scheme}` as Href);
    toast('A lesson plan belongs to a week of a scheme of work. Start the scheme first.');
    startScheme();
  };

  const planningLinks: readonly {
    title: string;
    subtitle: string;
    icon: 'clipboard' | 'notes' | 'book' | 'chart';
    bg: string;
    fg: string;
    onPress: () => void;
  }[] = [
    {
      title: 'Create Scheme of Work',
      subtitle: 'Term or year plan from the official curriculum',
      icon: 'clipboard',
      bg: Maple.successSoft,
      fg: Maple.successText,
      onPress: () => (plansSchemes ? startScheme() : router.push('/curriculum' as Href)),
    },
    {
      title: 'Create Lesson Plan',
      subtitle: 'Detailed, learner-centred lesson planning',
      icon: 'notes',
      bg: Maple.blueSoft,
      fg: Maple.blue,
      onPress: () => (plansSchemes ? planLesson() : router.push('/teach/studio' as Href)),
    },
    {
      title: 'View Curriculum',
      subtitle: 'Topics, learning outcomes and time allocations',
      icon: 'book',
      bg: Maple.blueSelected,
      fg: Maple.navy,
      onPress: () => router.push('/curriculum' as Href),
    },
    {
      title: 'Curriculum Coverage',
      subtitle: "See what's covered and what needs attention",
      icon: 'chart',
      bg: Maple.warningSoft,
      fg: Maple.warningText,
      onPress: () => setHubTab('curriculum'),
    },
  ];

  const kpis: readonly {
    value: string;
    label: string;
    icon: 'people' | 'school' | 'book' | 'chart' | 'check';
    cardBg: string;
    iconBg: string;
    fg: string;
    onPress: () => void;
  }[] = [
    {
      value: String(vm.counts.active),
      label: 'Active Classes',
      icon: 'people',
      cardBg: Maple.blueSoft,
      iconBg: Maple.blueSelected,
      fg: Maple.blue,
      onPress: () => {
        setHubTab('classes');
        setStatusTab('active');
      },
    },
    {
      value: String(vm.counts.totalStudents),
      label: 'Enrolled Students',
      icon: 'school',
      cardBg: Maple.successSoft,
      iconBg: Maple.surface,
      fg: Maple.successText,
      onPress: () => router.push('/teach/learners' as Href),
    },
    {
      value: String(vm.counts.subjectsCount),
      label: 'Subjects Teaching',
      icon: 'book',
      cardBg: Maple.blueSelected,
      iconBg: Maple.surface,
      fg: Maple.navy,
      onPress: () => setHubTab('curriculum'),
    },
    {
      value: `${vm.counts.avgCoverage}%`,
      label: 'Curriculum Coverage',
      icon: 'chart',
      cardBg: Maple.warningSoft,
      iconBg: Maple.surface,
      fg: Maple.warningText,
      onPress: () => setHubTab('curriculum'),
    },
    {
      value: String(pendingTasksCount),
      label: 'Pending Tasks',
      icon: 'check',
      cardBg: Maple.errorSoft,
      iconBg: Maple.surface,
      fg: Maple.error,
      onPress: () => router.push('/teach/grading' as Href),
    },
  ];

  const hubTabs: readonly { id: HubTab; label: string; icon: 'grid' | 'people' | 'calendar' | 'book' | 'flag' | 'heart' | 'play' | 'chart' }[] = [
    { id: 'overview', label: 'Overview', icon: 'grid' },
    { id: 'classes', label: `Classes (${totalCount})`, icon: 'people' },
    { id: 'planning', label: 'Planning', icon: 'calendar' },
    { id: 'curriculum', label: 'Curriculum', icon: 'book' },
    // Only a patron of a school's co-curricular activity sees its tab (N8a).
    ...(patronOf > 0 ? [{ id: 'cocurricular' as const, label: `Co-curricular (${patronOf})`, icon: 'flag' as const }] : []),
    // Every member of staff opens the counselling guide; counsellors also keep their private record there (N8c).
    ...(liveMode ? [{ id: 'counselling' as const, label: 'Counselling', icon: 'heart' as const }] : []),
    { id: 'resources', label: 'Resources', icon: 'play' },
    { id: 'reports', label: 'Reports', icon: 'chart' },
  ];

  return (
    <PageScroll style={styles.scroll} contentContainerStyle={[styles.container, page.box]}>
      <View style={[styles.layout, wide && styles.layoutWide]}>
        {/* LEFT MAIN COLUMN */}
        <View style={styles.mainCol}>
          {/* 1. HERO BANNER */}
          <View style={styles.heroCard}>
            <View style={styles.heroTopRow}>
              <View style={styles.heroCopy}>
                <Text style={[page.title, styles.heroTitle]} {...PAGE_TITLE}>
                  Classes
                </Text>
                <Text style={[TypeScale.bodySecondary, styles.heroSub]}>
                  Create, manage and plan your online classes. Deliver curriculum-aligned learning, track progress and organize your teaching.
                </Text>
              </View>
              <Button
                label="New Class"
                icon="plus"
                variant="accent"
                compact
                onPress={openCreateSheet}
              />
            </View>

            <View style={styles.heroPillsRow}>
              {[
                { icon: 'school' as const, text: `${vm.counts.active} Active Classes` },
                { icon: 'people' as const, text: `${vm.counts.totalStudents} Students` },
                { icon: 'book' as const, text: `${vm.counts.subjectsCount} Subjects` },
                { icon: 'calendar' as const, text: heroTerm },
              ].map((pill) => (
                <View key={pill.text} style={styles.heroPill}>
                  <Icon name={pill.icon} size={13} color={Maple.white} />
                  <Text style={[TypeScale.meta, styles.heroPillText]}>{pill.text}</Text>
                </View>
              ))}
            </View>
          </View>

          {/* 2. HORIZONTAL SUB-TAB STRIP */}
          <Panel style={styles.subTabPanel}>
            <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.subTabList} role="tablist" accessibilityLabel="Class spaces">
              {hubTabs.map((t) => {
                const on = hubTab === t.id;
                return (
                  <Tap
                    key={t.id}
                    role="tab"
                    label={t.label}
                    selected={on}
                    onPress={() => setHubTab(t.id)}
                    onLayout={placed(t.id)}
                    style={[styles.subTab, on && styles.subTabOn]}>
                    <Icon name={t.icon} size={14} color={on ? Maple.blue : Maple.muted} />
                    <Text style={[TypeScale.label, on ? styles.tabLabelOn : styles.tabLabelOff]}>{t.label}</Text>
                  </Tap>
                );
              })}
            </ScrollView>
          </Panel>

          {/* 3. YOUR TEACHING OVERVIEW (KPI Strip — shown on Overview) */}
          {hubTab === 'overview' ? (
            <Panel style={styles.sectionPanel}>
              <View style={styles.sectionHeader}>
                <View style={styles.headWords}>
                  <Text style={[TypeScale.cardTitle, styles.sectionTitleBold]}>Your teaching overview</Text>
                  <Type role="meta">A snapshot of your classes, learners and teaching progress this term.</Type>
                </View>
                <View style={styles.termCluster}>
                  <Text style={[TypeScale.meta, styles.toolbarCaption]}>Academic Term</Text>
                  <Tap label={`Filter academic term: ${termFilter}`} onPress={cycleTerm} style={styles.termPill}>
                    <Icon name="calendar" size={13} color={Maple.blue} />
                    <Text style={[TypeScale.meta, styles.dropdownValText]}>{termFilter}</Text>
                    <Icon name="chevronDown" size={11} color={Maple.muted} />
                  </Tap>
                </View>
              </View>

              <View style={[styles.kpiRow, wide && styles.kpiRowWide]}>
                {kpis.map((k) => (
                  <Tap
                    key={k.label}
                    onPress={k.onPress}
                    style={[styles.kpiTile, wide && styles.kpiTileWide, { backgroundColor: k.cardBg }]}>
                    <View style={[styles.kpiIconCircle, { backgroundColor: k.iconBg }]}>
                      <Icon name={k.icon} size={16} color={k.fg} />
                    </View>
                    <View style={styles.flexOne}>
                      <Text style={[TypeScale.sectionTitle, styles.kpiNum]} numberOfLines={1}>
                        {k.value}
                      </Text>
                      <Text style={[TypeScale.meta, styles.kpiLabelText]} numberOfLines={1}>
                        {k.label}
                      </Text>
                    </View>
                  </Tap>
                ))}
              </View>
            </Panel>
          ) : null}

          {/* 4. MY CLASSES (Overview & Classes tabs) */}
          {hubTab === 'overview' || hubTab === 'classes' ? (
            <Panel style={[styles.sectionPanel, wide && styles.sectionPanelFill]}>
              {/* Header + Search + Card/Table Toggle */}
              <View style={styles.classesTopRow}>
                <View style={styles.classesTitleCol}>
                  <Text style={[TypeScale.cardTitle, styles.sectionTitleBold]}>My Classes</Text>
                  <Type role="meta">Manage your classes, monitor progress and access planning tools.</Type>
                </View>

                <View style={styles.searchToggleRow}>
                  <View style={styles.searchBox}>
                    <Icon name="search" size={14} color={Maple.muted} />
                    <TextInput
                      value={query}
                      onChangeText={setQuery}
                      placeholder="Search classes, students or join code..."
                      placeholderTextColor={Maple.muted}
                      accessibilityLabel="Search classes, students or join code"
                      style={styles.searchInput}
                    />
                    {query ? (
                      <Tap label="Clear class search" onPress={() => setQuery('')}>
                        <Icon name="close" size={13} color={Maple.muted} />
                      </Tap>
                    ) : null}
                  </View>

                  <View style={styles.viewToggle}>
                    <Tap
                      label="Card View"
                      selected={viewMode === 'card'}
                      onPress={() => setViewMode('card')}
                      style={[styles.viewBtn, viewMode === 'card' && styles.viewBtnOn]}>
                      <Icon name="grid" size={13} color={viewMode === 'card' ? Maple.white : Maple.muted} />
                      <Text style={[TypeScale.meta, { color: viewMode === 'card' ? Maple.white : Maple.navy }]}>
                        Card View
                      </Text>
                    </Tap>
                    <Tap
                      label="Table View"
                      selected={viewMode === 'table'}
                      onPress={() => setViewMode('table')}
                      style={[styles.viewBtn, viewMode === 'table' && styles.viewBtnOn]}>
                      <Icon name="list" size={13} color={viewMode === 'table' ? Maple.white : Maple.muted} />
                      <Text style={[TypeScale.meta, { color: viewMode === 'table' ? Maple.white : Maple.navy }]}>
                        Table View
                      </Text>
                    </Tap>
                  </View>
                </View>
              </View>

              {/* Status Filter Pills + Subject & Sort Dropdowns */}
              <View style={styles.filterBar}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.statusPills} role="tablist" accessibilityLabel="Classes by status">
                  {(
                    [
                      { key: 'all', label: `All Classes (${totalCount})` },
                      { key: 'active', label: `Active (${vm.counts.active})` },
                      { key: 'draft', label: `Drafts (${vm.counts.draft})` },
                      { key: 'archived', label: `Archived (${vm.counts.archived})` },
                    ] as const
                  ).map((st) => {
                    const on = statusTab === st.key;
                    return (
                      <Tap
                        key={st.key}
                        role="tab"
                        label={st.label}
                        selected={on}
                        onPress={() => setStatusTab(st.key)}
                        style={[styles.statusPill, on && styles.statusPillOn]}>
                        <Text style={[TypeScale.meta, on ? styles.pillTextOn : styles.pillTextOff]}>{st.label}</Text>
                      </Tap>
                    );
                  })}
                </ScrollView>

                <View style={styles.dropdownRow}>
                  <Tap label={`Filter subject: ${subjectFilter}`} onPress={cycleSubject} style={styles.dropdownPill}>
                    <Text style={[TypeScale.meta, styles.toolbarCaption]}>Subject:</Text>
                    <Text style={[TypeScale.meta, styles.dropdownValText]}>{subjectFilter}</Text>
                    <Icon name="chevronDown" size={11} color={Maple.muted} />
                  </Tap>

                  <Tap hint="Changes the order of the classes" onPress={cycleSort} style={styles.dropdownPill}>
                    <Text style={[TypeScale.meta, styles.toolbarCaption]}>Sort by:</Text>
                    <Text style={[TypeScale.meta, styles.dropdownValText]}>{SORT_LABELS[sortMode]}</Text>
                    <Icon name="chevronDown" size={11} color={Maple.muted} />
                  </Tap>
                </View>
              </View>

              {/* Class Cards (2-col) or Table View */}
              {filtered.length === 0 ? (
                <EmptyState
                  icon="school"
                  title="No classes match your filter"
                  body="Try clearing your search or create a new class space."
                  action={<Button label="Create Class" icon="plus" compact onPress={openCreateSheet} />}
                />
              ) : viewMode === 'card' ? (
                <View style={styles.cardsStack}>
                  {(wide ? cardRows : filtered.map((sp): [ClassSpaceItem, ClassSpaceItem | null] => [sp, null])).map(
                    ([left, right], rIdx) => (
                      <View key={`${left.id}-${rIdx}`} style={[styles.cardsRow, wide && styles.cardsRowWide]}>
                        {[left, ...(wide ? [right] : [])].map((sp, cIdx) =>
                          sp ? (
                            <View key={sp.id} style={[styles.classCard, wide && styles.classCardHalf]}>
                              <View style={styles.cardBodyTop}>
                                {/* Card Header */}
                                <View style={styles.cardTopRow}>
                                  {sp.thumb ? (
                                    <Image decorative source={sp.thumb} style={styles.cardThumb} contentFit="cover" />
                                  ) : (
                                    <View style={styles.cardThumbFallback}>
                                      <Icon name="book" size={18} color={Maple.blue} />
                                    </View>
                                  )}
                                  <View style={styles.flexOne}>
                                    <Type role="cardTitle" lines={1}>
                                      {sp.title}
                                    </Type>
                                    <Type role="meta" lines={1}>
                                      {classAbout(sp.gradeLevel, sp.subject)}
                                    </Type>
                                  </View>
                                  <Badge label={statusTitle(sp.status)} tone={statusTone(sp.status)} />
                                  {sp.schoolClass ? null : (
                                    <Tap
                                      label={`Manage ${sp.title}`}
                                      onPress={() => openManage(sp)}
                                      style={styles.moreBtn}>
                                      <Icon name="more" size={15} color={Maple.muted} />
                                    </Tap>
                                  )}
                                </View>

                                {/* Meta Strip: Students · Term · Code · Invite */}
                                <View style={styles.cardMetaRow}>
                                  <View style={styles.metaChip}>
                                    <Icon name="people" size={13} color={Maple.muted} />
                                    <View>
                                      <Text style={[TypeScale.meta, { color: Maple.navy }]}>
                                        {sp.schoolClass ? sp.studentsCount : `${sp.studentsCount} / ${sp.capacity}`}
                                      </Text>
                                      <Type role="meta">Students</Type>
                                    </View>
                                  </View>

                                  <View style={styles.metaChip}>
                                    <Icon name="calendar" size={13} color={Maple.muted} />
                                    <View>
                                      <Text style={[TypeScale.meta, { color: Maple.navy }]} numberOfLines={1}>
                                        {sp.termTitle}
                                      </Text>
                                      <Type role="meta" lines={1}>
                                        {sp.termDates}
                                      </Type>
                                    </View>
                                  </View>

                                  {sp.schoolClass ? (
                                    <View style={styles.metaChip}>
                                      <Icon name="school" size={13} color={Maple.muted} />
                                      <View style={styles.flexOne}>
                                        <Text style={[TypeScale.meta, { color: Maple.navy }]} numberOfLines={1}>
                                          {sp.schoolClass.school}
                                        </Text>
                                        <Type role="meta">School class</Type>
                                      </View>
                                    </View>
                                  ) : (
                                    <>
                                      <Tap
                                        label={`Copy join code ${sp.joinCode}`}
                                        onPress={() => void copyOrShare(sp.joinCode, `Copied join code ${sp.joinCode}.`)}
                                        style={styles.codePill}>
                                        <Icon name="grid" size={12} color={Maple.blue} />
                                        <Text style={[TypeScale.meta, { color: Maple.navy }]}>{sp.joinCode}</Text>
                                        <Icon name="clipboard" size={12} color={Maple.muted} />
                                      </Tap>

                                      <Tap
                                        label={`Share invite for ${sp.title}`}
                                        onPress={() => void shareText(inviteShareMessage(sp))}
                                        style={styles.invitePill}>
                                        <Icon name="send" size={12} color={Maple.successText} />
                                        <Text style={[TypeScale.meta, { color: Maple.successText }]}>Invite</Text>
                                      </Tap>
                                    </>
                                  )}
                                </View>

                                {/* Curriculum Coverage Progress */}
                                {sp.schoolClass ? null : (
                                  <View style={styles.coverageRow}>
                                    <Type role="meta">Curriculum Coverage</Type>
                                    <View style={styles.coverageTrack}>
                                      <View style={[styles.coverageFill, { width: `${sp.curriculumCoverage}%` }]} />
                                    </View>
                                    <Text style={[TypeScale.label, { color: Maple.navy }]}>{sp.curriculumCoverage}%</Text>
                                  </View>
                                )}
                              </View>

                              {/* Bottom Footer Actions */}
                              <View style={styles.cardFooter}>
                                <View style={styles.cardLinksRow}>
                                  <Tap
                                    label={`Plan lessons for ${sp.title}`}
                                    onPress={() => router.push('/teach/studio' as Href)}
                                    style={styles.footerLink}>
                                    <Icon name="notes" size={13} color={Maple.blue} />
                                    <Text style={[TypeScale.meta, { color: Maple.navy }]}>Plan Lessons</Text>
                                  </Tap>

                                  <Tap
                                    label={`Open ${sp.subject} subject resources for ${sp.title}`}
                                    onPress={() => router.push(subjectLibrary(sp.subject) as Href)}
                                    style={styles.footerLink}>
                                    <Icon name="layers" size={13} color={Maple.blue} />
                                    <Text style={[TypeScale.meta, { color: Maple.navy }]}>Subject Resources</Text>
                                  </Tap>

                                  <Tap
                                    label={`Scheme of work for ${sp.title}`}
                                    onPress={() => router.push('/curriculum' as Href)}
                                    style={styles.footerLink}>
                                    <Icon name="book" size={13} color={Maple.blue} />
                                    <Text style={[TypeScale.meta, { color: Maple.navy }]}>Scheme of Work</Text>
                                  </Tap>

                                  <Tap
                                    label={`Progress for ${sp.title}`}
                                    onPress={() => router.push('/teach/learners' as Href)}
                                    style={styles.footerLink}>
                                    <Icon name="chart" size={13} color={Maple.blue} />
                                    <Text style={[TypeScale.meta, { color: Maple.navy }]}>Progress</Text>
                                  </Tap>
                                </View>

                                <View style={styles.rowBtns}>
                                  <MarksButton item={sp} />
                                  {sp.schoolClass ? null : <Button label="Manage" variant="secondary" compact onPress={() => openManage(sp)} />}
                                </View>
                              </View>
                            </View>
                          ) : (
                            <View key={`spacer-${rIdx}-${cIdx}`} style={styles.cardSpacer} />
                          ),
                        )}
                      </View>
                    ),
                  )}
                </View>
              ) : (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={true}
                  contentContainerStyle={styles.tableScrollContent}>
                  <View style={styles.tableWrap}>
                    <View style={styles.tableHead}>
                      <View style={styles.colClass}>
                        <Type role="meta">Class</Type>
                      </View>
                      <View style={styles.colStudents}>
                        <Type role="meta">Students</Type>
                      </View>
                      <View style={styles.colCoverage}>
                        <Type role="meta">Coverage</Type>
                      </View>
                      <View style={styles.colCode}>
                        <Type role="meta">Join Code</Type>
                      </View>
                      <View style={styles.colStatus}>
                        <Type role="meta">Status</Type>
                      </View>
                      <View style={styles.colAct}>
                        <Type role="meta">Actions</Type>
                      </View>
                    </View>

                    {filtered.map((sp) => (
                      <View key={sp.id} style={styles.tableRow}>
                        <View style={[styles.colClass, styles.rowTitleCell]}>
                          {sp.thumb ? (
                            <Image decorative source={sp.thumb} style={styles.smallThumb} contentFit="cover" />
                          ) : (
                            <View style={styles.smallThumbFallback}>
                              <Icon name="book" size={14} color={Maple.blue} />
                            </View>
                          )}
                          <View style={styles.flexOne}>
                            <Type role="label" lines={1}>
                              {sp.title}
                            </Type>
                            <Type role="meta" lines={1}>
                              {classAbout(sp.gradeLevel, sp.subject)}
                            </Type>
                          </View>
                        </View>

                        <View style={styles.colStudents}>
                          <Type role="meta">
                            {sp.schoolClass
                              ? sp.studentsCount
                              : `${sp.studentsCount} / ${sp.capacity} (${fillPercent(sp.studentsCount, sp.capacity)}%)`}
                          </Type>
                        </View>

                        <View style={[styles.colCoverage, styles.tableCovCell]}>
                          {sp.schoolClass ? null : (
                            <>
                              <View style={styles.coverageTrack}>
                                <View style={[styles.coverageFill, { width: `${sp.curriculumCoverage}%` }]} />
                              </View>
                              <Type role="meta">{sp.curriculumCoverage}%</Type>
                            </>
                          )}
                        </View>

                        <View style={styles.colCode}>
                          {sp.schoolClass ? null : (
                            <Tap
                              label={`Copy code ${sp.joinCode}`}
                              onPress={() => void copyOrShare(sp.joinCode, `Copied join code ${sp.joinCode}.`)}
                              style={styles.codePill}>
                              <Text style={[TypeScale.meta, { color: Maple.navy }]}>{sp.joinCode}</Text>
                              <Icon name="clipboard" size={11} color={Maple.muted} />
                            </Tap>
                          )}
                        </View>

                        <View style={styles.colStatus}>
                          <Badge label={statusTitle(sp.status)} tone={statusTone(sp.status)} />
                        </View>

                        <View style={styles.colAct}>
                          <MarksButton item={sp} />
                          {sp.schoolClass ? null : <Button label="Manage" variant="secondary" compact onPress={() => openManage(sp)} />}
                        </View>
                      </View>
                    ))}
                  </View>
                </ScrollView>
              )}
            </Panel>
          ) : null}

          {/* TAB: PLANNING */}
          {hubTab === 'planning' ? (
            <View style={styles.subList}>
              {liveMode ? (
                <SchemesOfWork onOpen={(id) => router.push(`/curriculum?scheme=${id}` as Href)} starting={startingScheme} onStarted={() => setStartingScheme(false)} />
              ) : null}
              <Panel style={styles.sectionPanel}>
                <Type role="cardTitle">Lesson & Scheme Planning</Type>
                <Type role="meta">
                  Jump directly into lesson planning or syllabus mapping for any of your active classes.
                </Type>
                <View style={styles.subList}>
                  {activeSpaces.map((sp) => (
                    <View key={sp.id} style={styles.subRow}>
                      <View style={styles.headWords}>
                        <Type role="label">{sp.title}</Type>
                        <Type role="meta">
                          {sp.schoolClass ? sp.termTitle : `${sp.termTitle} · ${sp.curriculumCoverage}% curriculum covered`}
                        </Type>
                      </View>
                      <View style={styles.rowBtns}>
                        <Button
                          label="Plan Lessons"
                          variant="secondary"
                          compact
                          onPress={() => router.push('/teach/studio' as Href)}
                        />
                        <Button
                          label="Scheme of Work"
                          compact
                          onPress={() => router.push('/curriculum' as Href)}
                        />
                      </View>
                    </View>
                  ))}
                </View>
              </Panel>
            </View>
          ) : null}

          {/* TAB: CURRICULUM */}
          {hubTab === 'curriculum' ? (
            <View style={styles.subList}>
              {liveMode ? <ClassCurriculumPanel /> : null}
              <Panel style={styles.sectionPanel}>
                <View style={styles.sectionHeader}>
                  <View style={styles.headWords}>
                    <Type role="cardTitle">Curriculum Coverage by Class</Type>
                    <Type role="meta">
                      Average coverage across active classes: {vm.counts.avgCoverage}%. Click Update to adjust coverage.
                    </Type>
                  </View>
                  <Button
                    label="Browse Official Curriculum"
                    icon="book"
                    variant="secondary"
                    compact
                    onPress={() => router.push('/curriculum' as Href)}
                  />
                </View>
                <View style={styles.subList}>
                  {ownSpaces.map((sp) => (
                    <View key={sp.id} style={styles.covItemCard}>
                      <View style={styles.covItemTop}>
                        <View style={styles.headWords}>
                          <Type role="label">{sp.title}</Type>
                          <Type role="meta">
                            {sp.gradeLevel} · {sp.subject} · {sp.termTitle}
                          </Type>
                        </View>
                        <Text style={[TypeScale.label, { color: Maple.navy }]}>{sp.curriculumCoverage}%</Text>
                        <Button
                          label="Subject Page"
                          variant="secondary"
                          compact
                          onPress={() => router.push('/curriculum' as Href)}
                        />
                        <Button label="Update" variant="secondary" compact onPress={() => openManage(sp)} />
                      </View>
                      <View style={styles.coverageTrack}>
                        <View style={[styles.coverageFill, { width: `${sp.curriculumCoverage}%` }]} />
                      </View>
                    </View>
                  ))}
                </View>
              </Panel>
            </View>
          ) : null}

          {/* TAB: CO-CURRICULAR (a patron's activities, docs/curriculum-ncdc.md section 14) */}
          {hubTab === 'cocurricular' && liveMode ? <CoCurricularPanel /> : null}
          {hubTab === 'counselling' && liveMode ? <CounsellingPanel /> : null}

          {/* TAB: RESOURCES */}
          {hubTab === 'resources' ? (
            <Panel style={styles.sectionPanel}>
              <View style={styles.sectionHeader}>
                <View style={styles.headWords}>
                  <Type role="cardTitle">Class Resources & Library</Type>
                  <Type role="meta">
                    Share worksheets, past papers, and revision packs with your class spaces.
                  </Type>
                </View>
                <Button
                  label="Open Library"
                  icon="book"
                  compact
                  onPress={() => router.push('/learn/library' as Href)}
                />
              </View>
              <View style={styles.subList}>
                {activeSpaces.map((sp) => (
                  <View key={sp.id} style={styles.subRow}>
                    <View style={styles.headWords}>
                      <Type role="label">{sp.title}</Type>
                      <Type role="meta">
                        {sp.studentsCount} students · {sp.schoolClass ? sp.schoolClass.school : `Join code ${sp.joinCode}`}
                      </Type>
                    </View>
                    <View style={styles.rowBtns}>
                      <Button
                        label="Subject Resources"
                        compact
                        onPress={() => router.push(subjectLibrary(sp.subject) as Href)}
                      />
                      <Button
                        label="Open Library"
                        variant="secondary"
                        compact
                        onPress={() => router.push('/learn/library' as Href)}
                      />
                    </View>
                  </View>
                ))}
              </View>
            </Panel>
          ) : null}

          {/* TAB: REPORTS */}
          {hubTab === 'reports' ? (
            <Panel style={styles.sectionPanel}>
              <View style={styles.sectionHeader}>
                <View style={styles.headWords}>
                  <Type role="cardTitle">Class Mastery & Marking Reports</Type>
                  <Type role="meta">
                    Review student competency heatmaps and pending marking across your classes.
                  </Type>
                </View>
                <Button
                  label="Open Mastery Heatmap"
                  icon="people"
                  compact
                  onPress={() => router.push('/teach/learners' as Href)}
                />
              </View>
              <View style={styles.subList}>
                {activeSpaces.map((sp) => (
                  <View key={sp.id} style={styles.subRow}>
                    <View style={styles.headWords}>
                      <Type role="label">{sp.title}</Type>
                      <Type role="meta">
                        {sp.schoolClass
                          ? `${sp.studentsCount} enrolled`
                          : `${sp.studentsCount} / ${sp.capacity} enrolled · ${sp.curriculumCoverage}% coverage`}
                      </Type>
                    </View>
                    <View style={styles.rowBtns}>
                      <Button
                        label="Mastery"
                        variant="secondary"
                        compact
                        onPress={() => router.push('/teach/learners' as Href)}
                      />
                      <Button
                        label="Marking"
                        variant="secondary"
                        compact
                        onPress={() => router.push('/teach/grading' as Href)}
                      />
                    </View>
                  </View>
                ))}
              </View>
            </Panel>
          ) : null}
        </View>

        {/* RIGHT RAIL COLUMN */}
        <View style={[styles.rightRail, wide && styles.rightRailWide]}>
          {/* 1. Curriculum Planning Hub */}
          <Panel style={styles.railCard}>
            <View style={styles.hubHero}>
              <View style={styles.hubHeroIcon}>
                <Icon name="calendar" size={16} color={Maple.blue} />
              </View>
              <View style={styles.flexOne}>
                <Text style={[TypeScale.cardTitle, styles.sectionTitleBold]}>Curriculum Planning Hub</Text>
                <Type role="meta">Plan, organize and deliver curriculum-aligned teaching for your classes.</Type>
              </View>
            </View>

            <View style={styles.hubLinks}>
              {planningLinks.map((item) => (
                <Tap
                  key={item.title}
                  onPress={item.onPress}
                  style={styles.hubLinkRow}>
                  <View style={[styles.hubLinkIcon, { backgroundColor: item.bg }]}>
                    <Icon name={item.icon} size={15} color={item.fg} />
                  </View>
                  <View style={styles.flexOne}>
                    <Type role="label" lines={1}>
                      {item.title}
                    </Type>
                    <Type role="meta" lines={1}>
                      {item.subtitle}
                    </Type>
                  </View>
                  <Icon name="chevronRight" size={14} color={Maple.muted} />
                </Tap>
              ))}
            </View>
          </Panel>

          {/* 2. This Week's Teaching */}
          <Panel style={styles.railCard}>
            <View style={styles.railHead}>
              <View style={styles.flexOne}>
                <Text style={[TypeScale.cardTitle, styles.sectionTitleBold]}>This Week&apos;s Teaching</Text>
                <Type role="meta">{weekLabel}</Type>
              </View>
              <Tap label="Open Schedule" onPress={() => router.push('/teach/calendar' as Href)}>
                <Text style={[TypeScale.meta, styles.linkBlueBold]}>Open Schedule</Text>
              </Tap>
            </View>

            <View style={styles.dayStrip}>
              {weekDays.map((d) => {
                const on = selectedDay === d.dayIndex;
                return (
                  <Tap
                    key={d.dayIndex}
                    selected={on}
                    onPress={() => setSelectedDay(d.dayIndex)}
                    style={[styles.dayCell, on && styles.dayCellOn]}>
                    <Text style={[TypeScale.meta, { color: on ? Maple.onBlueMuted : Maple.muted }]}>{d.short}</Text>
                    <Text style={[TypeScale.label, { color: on ? Maple.white : Maple.navy }]}>{d.dateNum}</Text>
                  </Tap>
                );
              })}
            </View>

            <View style={styles.timeline}>
              {daySlots.length === 0 ? (
                <Type role="meta">No classes scheduled on this day.</Type>
              ) : (
                daySlots.map((slot) => (
                  <View key={slot.id} style={styles.timelineItem}>
                    <View style={styles.timelineDot} />
                    <View style={styles.flexOne}>
                      <Type role="meta">{slot.timeRange}</Type>
                      <Type role="label" lines={2}>
                        {slot.title}
                      </Type>
                    </View>
                  </View>
                ))
              )}
            </View>

            <Button
              label="View Full Schedule"
              icon="calendar"
              variant="secondary"
              compact
              onPress={() => router.push('/teach/calendar' as Href)}
            />
          </Panel>

          {/* 3. My Teaching Tasks */}
          <Panel style={[styles.railCard, wide && styles.railCardFill]}>
            <View style={styles.railHead}>
              <Text style={[TypeScale.cardTitle, styles.sectionTitleBold]}>
                My Teaching Tasks ({pendingTasksCount})
              </Text>
              <Tap label="View all tasks" onPress={() => router.push('/teach/grading' as Href)}>
                <Text style={[TypeScale.meta, styles.linkBlueBold]}>View All</Text>
              </Tap>
            </View>

            <View style={styles.taskList}>
              {tasks.map((t) => {
                const badgeColor =
                  t.tone === 'danger' ? Maple.errorText : t.tone === 'warning' ? Maple.warningText : Maple.blue;
                const iconBg =
                  t.tone === 'danger'
                    ? Maple.errorSoft
                    : t.tone === 'warning'
                      ? Maple.warningSoft
                      : Maple.blueSoft;
                return (
                  <Tap
                    key={t.id}
                    label={t.title}
                    onPress={() => router.push(t.href as Href)}
                    style={styles.taskRow}>
                    <View style={[styles.taskIcon, { backgroundColor: iconBg }]}>
                      <Icon
                        name={t.tone === 'danger' ? 'clipboard' : t.tone === 'warning' ? 'notes' : 'book'}
                        size={14}
                        color={badgeColor}
                      />
                    </View>
                    <Type role="meta" lines={2} style={styles.flexOne}>
                      {t.title}
                    </Type>
                    <Text style={[TypeScale.meta, { color: badgeColor }]}>{t.badge}</Text>
                  </Tap>
                );
              })}
            </View>
          </Panel>
        </View>
      </View>

      {/* Sheet 1: Create New Class Space */}
      <Sheet visible={createOpen} onClose={() => setCreateOpen(false)} title="Create a Class Space">
        <View style={styles.sheetBody}>
          <Type role="meta">Set up a class in minutes with a 6-digit join code or WhatsApp invite link.</Type>
          <Field
            label="Class name"
            value={newTitle}
            onChangeText={setNewTitle}
            placeholder="e.g. O-Level Mathematics"
          />

          {newClass || pickedClass === NO_CLASS ? (
            <View style={styles.pickerBlock}>
              <SelectBox
                label="Your class"
                showLabel
                value={newClass ? String(newClass.id) : NO_CLASS}
                options={[
                  ...vm.box.classes.map((c) => ({ key: String(c.id), label: c.label })),
                  ...(vm.box.needsClass ? [] : [{ key: NO_CLASS, label: 'My own teaching, not a school class' }]),
                ]}
                onChange={setPickedClass}
              />
              {newClass ? <Type role="meta">{newClass.about}</Type> : null}
            </View>
          ) : null}

          {newClass ? null : (
            <>
              <View style={styles.pickerBlock}>
                <Type role="meta">Grade / Level</Type>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                  {vm.box.grades.map((opt) => {
                    const on = newGrade === opt;
                    return (
                      <Tap
                        key={opt}
                        label={`Grade ${opt}`}
                        selected={on}
                        onPress={() => setNewGrade(opt)}
                        style={[styles.selectChip, on && styles.selectChipOn]}>
                        <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.body }]}>{opt}</Text>
                      </Tap>
                    );
                  })}
                </ScrollView>
              </View>

              <View style={styles.pickerBlock}>
                <Type role="meta">Subject</Type>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                  {vm.box.subjects.map((opt) => {
                    const on = newSubject === opt;
                    return (
                      <Tap
                        key={opt}
                        label={`Subject ${opt}`}
                        selected={on}
                        onPress={() => setNewSubject(opt)}
                        style={[styles.selectChip, on && styles.selectChipOn]}>
                        <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.body }]}>{opt}</Text>
                      </Tap>
                    );
                  })}
                </ScrollView>
              </View>
            </>
          )}

          <View style={styles.twoColRow}>
            <View style={styles.flexOne}>
              <Type role="meta">Term</Type>
              <Tap
                label="Change term"
                disabled={Boolean(newClass)}
                onPress={() => setNewTermIdx((i) => i + 1)}
                style={styles.selectBox}>
                <Text style={[TypeScale.meta, { color: Maple.navy }]}>
                  {newClass ? newClass.term || 'No term set' : vm.box.terms[newTermIdx % vm.box.terms.length]?.label}
                </Text>
                <Icon name="chevronDown" size={12} color={Maple.muted} />
              </Tap>
            </View>
            <View style={styles.capacityCol}>
              <Type role="meta">Capacity</Type>
              <View style={styles.stepperBox}>
                <Tap
                  label="Decrease capacity"
                  onPress={() => setNewCapacity((n) => Math.max(10, n - 5))}
                  style={styles.stepBtn}>
                  <Text style={[TypeScale.label, { color: Maple.navy }]}>−</Text>
                </Tap>
                <Text accessibilityLiveRegion="polite" style={[TypeScale.label, { color: Maple.navy }]}>{newCapacity}</Text>
                <Tap
                  label="Increase capacity"
                  onPress={() => setNewCapacity((n) => Math.min(200, n + 5))}
                  style={styles.stepBtn}>
                  <Text style={[TypeScale.label, { color: Maple.navy }]}>+</Text>
                </Tap>
              </View>
            </View>
          </View>

          <View style={styles.twoColRow}>
            {(
              [
                { id: 'code', label: '6-Digit Join Code' },
                { id: 'whatsapp', label: 'WhatsApp Invite' },
              ] as const
            ).map((opt) => {
              const on = newJoinMethod === opt.id;
              return (
                <Tap
                  key={opt.id}
                  label={opt.label}
                  selected={on}
                  onPress={() => setNewJoinMethod(opt.id)}
                  style={[styles.selectChip, styles.flexOne, on && styles.selectChipOn]}>
                  <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.navy }]}>{opt.label}</Text>
                </Tap>
              );
            })}
          </View>

          <ErrorText message={createError} />

          <View style={styles.sheetActionRow}>
            <Button
              label="Create Active Class"
              icon="plus"
              busy={busy}
              onPress={() => void submitCreate('active')}
            />
            <Button
              label="Save Draft"
              variant="secondary"
              busy={busy}
              onPress={() => void submitCreate('draft')}
            />
          </View>
        </View>
      </Sheet>

      {/* Sheet 2: Manage Class Space */}
      <Sheet
        visible={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing ? `Manage ${editing.title}` : 'Manage Class'}>
        {editing ? (
          <View style={styles.sheetBody}>
            <View style={styles.sheetCodeBox}>
              <View style={styles.flexOne}>
                <Type role="meta">6-Digit Join Code</Type>
                <Type role="cardTitle">{editing.joinCode}</Type>
              </View>
              <Button
                label="Copy"
                icon="clipboard"
                variant="secondary"
                compact
                onPress={() => void copyOrShare(editing.joinCode, `Copied join code ${editing.joinCode}.`)}
              />
              <Button
                label="Rotate"
                variant="secondary"
                compact
                busy={busy}
                onPress={() => void rotateJoinCode(editing)}
              />
            </View>

            <Field label="Class name" value={editTitle} onChangeText={setEditTitle} />
            <View style={styles.twoColRow}>
              <View style={styles.flexOne}>
                <Field label="Grade / Level" value={editGrade} onChangeText={setEditGrade} />
              </View>
              <View style={styles.flexOne}>
                <Field label="Subject" value={editSubject} onChangeText={setEditSubject} />
              </View>
            </View>
            <View style={styles.twoColRow}>
              <View style={styles.flexOne}>
                <Field label="Capacity" value={editCapacity} onChangeText={setEditCapacity} keyboardType="numeric" />
              </View>
              <View style={styles.flexOne}>
                <Field
                  label="Curriculum Coverage (%)"
                  value={editCoverage}
                  onChangeText={setEditCoverage}
                  keyboardType="numeric"
                />
              </View>
            </View>

            <ErrorText message={editError} />

            <Button label="Save Changes" icon="check" busy={busy} onPress={() => void saveManage()} />

            <View style={styles.sheetDivider} />

            <View style={styles.sheetActionRow}>
              {editing.status !== 'active' ? (
                <Button
                  label="Publish Active"
                  variant="secondary"
                  compact
                  busy={busy}
                  onPress={() => void changeStatus(editing, 'active')}
                />
              ) : null}
              {editing.status !== 'archived' ? (
                <Button
                  label="Archive"
                  variant="secondary"
                  compact
                  busy={busy}
                  onPress={() => void changeStatus(editing, 'archived')}
                />
              ) : null}
              <Button
                label="Share Referral"
                variant="secondary"
                compact
                onPress={() => void copyOrShare(vm.referralUrl, 'Copied school upgrade referral link.')}
              />
              <Button
                label="Delete"
                variant="danger"
                compact
                busy={busy}
                onPress={() => void confirmDelete(editing)}
              />
            </View>
          </View>
        ) : null}
      </Sheet>
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: Maple.canvas },
  container: {
    width: '100%',
    maxWidth: PAGE_MAX_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: PAGE_GUTTER,
    paddingVertical: Space.lg,
  },
  flexOne: { flex: 1, minWidth: 0 },
  /** A heading beside controls: they go under it where there isn't room for both. */
  headWords: { flexGrow: 1, flexShrink: 1, flexBasis: 220, minWidth: 220, gap: 2 },
  retryRow: { marginTop: Space.sm, alignSelf: 'flex-start' },

  layout: { gap: Space.md },
  layoutWide: { flexDirection: 'row', alignItems: 'stretch' },
  mainCol: { flex: 1, minWidth: 0, gap: Space.md },
  rightRail: { gap: Space.md },
  rightRailWide: { width: 320 },

  /* Hero Banner */
  heroCard: {
    borderRadius: Radii.panel,
    backgroundColor: Maple.navyDeep,
    padding: Space.lg,
    gap: Space.md,
  },
  heroTopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  heroCopy: { flex: 1, minWidth: 220, gap: Space.xxs },
  heroPillsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  heroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xxs,
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xxs,
    borderRadius: Radii.pill,
    backgroundColor: Maple.onBlueTint,
    borderWidth: 1,
    borderColor: Maple.onBlueLine,
  },

  /* Sub-tab Strip */
  subTabPanel: { paddingVertical: 0, paddingHorizontal: Space.sm },
  subTabList: { gap: Space.md },
  subTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xxs,
    paddingVertical: Space.sm,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  subTabOn: { borderBottomColor: Maple.blue },

  /* Panels */
  sectionPanel: { padding: Space.md, gap: Space.md },
  sectionPanelFill: { flex: 1 },
  sectionHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  termCluster: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  termPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xxs,
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },

  /* 5 Pastel KPI Tiles */
  kpiRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  kpiRowWide: { flexWrap: 'nowrap' },
  kpiTile: {
    flex: 1,
    minWidth: 140,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    padding: Space.sm,
    borderRadius: Radii.card,
  },
  kpiTileWide: { minWidth: 0 },
  kpiIconCircle: {
    width: 34,
    height: 34,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* My Classes Controls */
  classesTopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  classesTitleCol: { minWidth: 200, flexShrink: 1, gap: 2 },
  searchToggleRow: { flexShrink: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.xs },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    minWidth: 200,
    maxWidth: 260,
    height: 34,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.canvas,
  },
  searchInput: {
    flex: 1,
    color: Maple.navy,
    fontSize: TypeScale.meta.fontSize,
    alignSelf: 'stretch',
    paddingVertical: 0,
  },
  viewToggle: {
    flexDirection: 'row',
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    overflow: 'hidden',
  },
  viewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xxs,
    paddingHorizontal: Space.sm,
    height: 32,
    backgroundColor: Maple.surface,
  },
  viewBtnOn: { backgroundColor: Maple.blue },

  filterBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  statusPills: { gap: Space.xs },
  statusPill: {
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xxs,
    borderRadius: Radii.pill,
    backgroundColor: Maple.canvas,
  },
  statusPillOn: { backgroundColor: Maple.blue },

  dropdownRow: { flexShrink: 1, flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  dropdownPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xxs,
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xxs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },

  /* 2-Column Class Cards */
  cardsStack: { gap: Space.sm },
  cardsRow: { gap: Space.sm },
  cardsRowWide: { flexDirection: 'row', alignItems: 'stretch' },
  classCard: {
    width: '100%',
    padding: Space.md,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  classCardHalf: { flex: 1, minWidth: 0, width: undefined },
  cardBodyTop: { gap: Space.sm },
  cardSpacer: { flex: 1, minWidth: 0 },
  cardTopRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  cardThumb: { width: 44, height: 44, borderRadius: Radii.control },
  cardThumbFallback: {
    width: 44,
    height: 44,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSelected,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreBtn: { padding: Space.xxs },

  cardMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.xs,
    paddingVertical: Space.xs,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: Maple.canvas,
  },
  metaChip: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  codePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xxs,
    paddingHorizontal: Space.xs,
    paddingVertical: Space.xxs,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSoft,
    borderWidth: 1,
    borderColor: Maple.blueLine,
  },
  invitePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xxs,
    paddingHorizontal: Space.xs,
    paddingVertical: Space.xxs,
    borderRadius: Radii.control,
    backgroundColor: Maple.successSoft,
  },

  coverageRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  coverageTrack: {
    flex: 1,
    height: 6,
    borderRadius: Radii.pill,
    backgroundColor: Maple.blueSoft,
    overflow: 'hidden',
  },
  coverageFill: { height: '100%', borderRadius: Radii.pill, backgroundColor: Maple.blue },

  cardFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.xs,
    paddingTop: Space.xxs,
    borderTopWidth: 1,
    borderTopColor: Maple.canvas,
  },
  cardLinksRow: { flexDirection: 'row', flexWrap: 'wrap', flexShrink: 1, alignItems: 'center', gap: Space.sm },
  footerLink: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs },

  /* Table View */
  tableScrollContent: { flexGrow: 1 },
  tableWrap: { flex: 1, minWidth: 740, gap: 2 },
  tableHead: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Space.xs,
    borderBottomWidth: 1,
    borderBottomColor: Maple.border,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Space.sm,
    borderBottomWidth: 1,
    borderBottomColor: Maple.canvas,
  },
  colClass: { flex: 2.3, minWidth: 210, paddingRight: Space.sm },
  colStudents: { flex: 1.1, minWidth: 115, paddingRight: Space.sm },
  colCoverage: { flex: 1.3, minWidth: 125, paddingRight: Space.sm },
  colCode: { flex: 1.1, minWidth: 110, paddingRight: Space.sm },
  colStatus: { flex: 0.85, minWidth: 85, paddingRight: Space.sm },
  colAct: { width: 88, alignItems: 'flex-end', gap: Space.xxs },
  rowTitleCell: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  smallThumb: { width: 32, height: 32, borderRadius: Radii.control },
  smallThumbFallback: {
    width: 32,
    height: 32,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSelected,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tableCovCell: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },

  /* Secondary Sub-tab Lists */
  subList: { gap: Space.xs },
  subRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
    padding: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.canvas,
  },
  rowBtns: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.xs },
  covItemCard: {
    padding: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.canvas,
    gap: Space.xs,
  },
  covItemTop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.sm },

  /* Right Rail */
  railCard: { padding: Space.md, gap: Space.sm },
  railCardFill: { flex: 1 },
  hubHero: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Space.xs,
    padding: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSoft,
  },
  hubHeroIcon: {
    width: 32,
    height: 32,
    borderRadius: Radii.control,
    backgroundColor: Maple.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hubLinks: { gap: Space.xs },
  hubLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.xs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.canvas,
  },
  hubLinkIcon: {
    width: 30,
    height: 30,
    borderRadius: Radii.control,
    alignItems: 'center',
    justifyContent: 'center',
  },

  railHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.xs,
  },
  dayStrip: { flexDirection: 'row', justifyContent: 'space-between', gap: 2 },
  dayCell: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Space.xs,
    borderRadius: Radii.control,
    backgroundColor: Maple.canvas,
    gap: 2,
  },
  dayCellOn: { backgroundColor: Maple.blue },

  timeline: { gap: Space.sm, paddingVertical: Space.xxs },
  timelineItem: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.xs },
  timelineDot: {
    width: 8,
    height: 8,
    borderRadius: Radii.pill,
    backgroundColor: Maple.blue,
    marginTop: 5,
  },

  taskList: { gap: Space.xs },
  taskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    padding: Space.xs,
    borderRadius: Radii.control,
    backgroundColor: Maple.canvas,
  },
  taskIcon: {
    width: 28,
    height: 28,
    borderRadius: Radii.control,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Sheets */
  sheetBody: { gap: Space.sm },
  sheetCodeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    padding: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSoft,
    borderWidth: 1,
    borderColor: Maple.blueLine,
  },
  pickerBlock: { gap: Space.xxs },
  chipRow: { gap: Space.xs },
  selectChip: {
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    alignItems: 'center',
  },
  selectChipOn: { backgroundColor: Maple.blueSelected, borderColor: Maple.blueLine },
  twoColRow: { flexDirection: 'row', gap: Space.sm, alignItems: 'flex-end' },
  selectBox: {
    marginTop: Space.xxs,
    height: 40,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.xs,
  },
  capacityCol: { width: 128 },
  stepperBox: {
    marginTop: Space.xxs,
    height: 40,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Space.xs,
  },
  stepBtn: {
    width: 28,
    height: 28,
    borderRadius: Radii.control,
    backgroundColor: Maple.canvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetDivider: { height: 1, backgroundColor: Maple.border, marginVertical: Space.xxs },
  sheetActionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },

  /* /teach/earnings typography standard */
  heroTitle: { color: Maple.white, fontWeight: '800' },
  heroSub: { color: Maple.onBlueMuted },
  heroPillText: { color: Maple.white, fontWeight: '600' },
  tabLabelOn: { color: Maple.blue, fontWeight: '600' },
  tabLabelOff: { color: Maple.secondary, fontWeight: '500' },
  sectionTitleBold: { color: Maple.navy, fontWeight: '700', letterSpacing: -0.2 },
  toolbarCaption: { color: Maple.secondary, fontWeight: '600' },
  dropdownValText: { color: Maple.navy, fontWeight: '600' },
  kpiNum: { color: Maple.navy, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -0.3 },
  kpiLabelText: { color: Maple.secondary, fontWeight: '600' },
  pillTextOn: { color: Maple.white, fontWeight: '600' },
  pillTextOff: { color: Maple.body, fontWeight: '500' },
  linkBlueBold: { color: Maple.blue, fontWeight: '600' },
});
