import { type Href, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { toast } from '@/lib/toast';
import { todayISO } from '@/lib/today';
import type { components } from '@/lib/api/schema';
import type { MockData } from '@/mock';
import type { Program } from '@/mock/career-compass';

import { type Answers, areaMatches, type CareerSort, matchCareers, matchStrength, programStatus, searchCareers, sortCareers, stageFocus, subjectFit } from './careers';
import { bookSession, canContinue, cancelSession, compassProgress, counselingFromTomorrow, type InterestStep, type Slot, upcoming } from './compass';
import { paginate } from './directory';
import { careerProfile, type Preferences, withPreferences } from './profile';
import { type CompassSection, isLiveSection } from '@/lib/careers/sections';
import { addCareerStep } from './CareerPath';
import { mineOf } from './compass-data';
import type { CounsellingActions } from './counselling-api';
import { seedCounseling, seedSaves, setCounseling, type StepSource, toggleAction, toggleCareer, toggleProgram, useCareerSaves, useCounseling, wasPutBack } from './saved';

export type CC = MockData['learner']['careerCompass'];

/** A real build keeps the learner's Career Compass: whose it is, and how to save it. */
export interface CompassKeeper {
  owner: string;
  save: (mine: components['schemas']['CompassMine']) => void;
  /** Counselling on the API: the sessions come from `cc.counseling`, and booking, moving and cancelling go here. */
  counselling?: CounsellingActions;
}
const ANY = 'all';
const STEPS: readonly InterestStep[] = ['interests', 'work', 'skills', 'preferences', 'results'];
const pad = (n: number) => String(n).padStart(2, '0');
const nowLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** A design build's sample compass with its counselling times moved to start tomorrow, as the seed moves them. */
export function sampleFromToday(cc: CC): CC {
  return { ...cc, counseling: { ...cc.counseling, ...counselingFromTomorrow(cc.counseling, nowLocal()) } };
}

/** Everything the Premium Career Compass needs. Interests, saves, plans and counseling stay private to the learner. */
export function useCompass(cc: CC, urlTab?: string, keeper?: CompassKeeper, subject?: string) {
  // The section lives in the address (?tab=), so the sidebar, phone tabs and links all open it.
  const tab: CompassSection = isLiveSection(urlTab) ? urlTab : 'home';
  const setTab = (key: CompassSection) => router.setParams({ tab: key === 'home' ? undefined : key });
  const [answers, setAnswers] = useState<Answers>(cc.answers);
  const [prefs, setPrefs] = useState<Preferences>(cc.preferences);
  // What matching uses: the picks plus the interests the learner agreed with.
  const scored = withPreferences(answers, prefs);
  const [interests, setInterests] = useState(false);
  const [assessed, setAssessed] = useState(true);
  const [step, setStep] = useState<InterestStep | null>(null);
  const [view, setView] = useState<'assessment' | 'results'>('assessment');
  const [viewed, setViewed] = useState<readonly string[]>(cc.viewed);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState('');
  const [area, setAreaState] = useState<string | null>(null);
  const [picks, setPicks] = useState<{ level?: string; environment?: string; subject?: string; field?: string }>({});
  const subjects = [...new Set(cc.careers.flatMap((c) => c.strengths))].sort();
  // A subject's "Explore related careers" asks for the careers written with it.
  const [asked, setAsked] = useState<string | undefined>();
  if (subject !== asked) {
    setAsked(subject);
    setPicks({ subject: subjects.find((n) => n.toLowerCase() === subject?.toLowerCase()) });
  }
  const [sort, setSort] = useState<CareerSort>('relevant');
  const [page, setPage] = useState(1);
  const [grid, setGrid] = useState(true);
  const [howTo, setHowTo] = useState(false);
  const setArea = (a: string | null) => {
    setAreaState(a);
    setPage(1);
  };
  const [careerId, setCareerId] = useState<string | null>(null);
  const [programId, openProgram] = useState<string | null>(null);
  const [goalId, setGoalId] = useState<string | null>(null);
  const [field, setField] = useState(ANY);
  const [award, setAward] = useState(ANY);
  const [topic, setTopic] = useState<string>(cc.counseling.topics[0] ?? '');
  // The interest activity's answers are kept when the learner finishes it, not while they pick.
  const [kept, setKept] = useState<{ answers: Answers; preferences: Preferences }>({ answers: cc.answers, preferences: cc.preferences });
  seedSaves({ ...cc.saved, actions: cc.actions, events: cc.registrations }, keeper?.owner);
  const served = keeper?.counselling;
  if (!served) seedCounseling({ credits: cc.counseling.credits, sessions: cc.counseling.booked });
  const saves = useCareerSaves();
  const stored = useCounseling();
  const counseling = served ? { credits: cc.counseling.credits, sessions: cc.counseling.booked } : stored;
  const today = todayISO();
  useKeep(keeper, { ...kept, viewed, saves });

  const matches = matchCareers(cc.careers, scored);
  const found = sortCareers(searchCareers(cc.careers, { query, area: area ?? undefined, ...picks }), scored, sort);
  const openCareer = (id: string | null) => {
    setCareerId(id);
    if (id && !viewed.includes(id)) setViewed([...viewed, id]);
  };
  const stepAt = step ? STEPS.indexOf(step) : -1;
  const next = () => {
    if (!step || !canContinue(step, answers, prefs)) return;
    if (step === 'results') {
      setKept({ answers, preferences: prefs });
      setAssessed(true);
      setStep(null);
      setView('results');
      return toast('Saved. Your suggestions are updated.');
    }
    setStep(STEPS[stepAt + 1]);
  };
  const back = () => setStep(stepAt > 0 ? STEPS[stepAt - 1] : null);
  const goals = cc.careers.filter((c) => saves.careers.includes(c.id));
  const goal = goals.find((g) => g.id === goalId) ?? goals[0] ?? matches[0].career;
  const progress = compassProgress({
    assessed,
    viewed: viewed.length,
    savedCareers: saves.careers.length,
    subjectsFit: subjectFit(goal.essentials, cc.learner.subjects).status === 'meets',
    savedPrograms: saves.programs.length,
    applying: saves.actions.some((a) => a.done && a.text.startsWith('Apply')),
    roadmapSteps: saves.actions.length,
    sessions: counseling.sessions.length,
  }, { counseling: isLiveSection('counselor'), programs: isLiveSection('programs') });
  const uni = (id: string) => cc.universities.find((u) => u.id === id);
  const status = (p: Program) => programStatus(p.accreditation, today);
  const fit = (p: Program) => subjectFit(p.essentials, cc.learner.subjects);
  const scholarshipsFor = (p: Program) => cc.scholarships.filter((x) => p.scholarshipIds.includes(x.id));
  const goalPrograms = cc.programs.filter((p) => goal.programIds.includes(p.id));
  const savedPrograms = cc.programs.filter((p) => saves.programs.includes(p.id));
  const fields = [...new Set(cc.programs.map((p) => p.faculty))];
  const programs = cc.programs.filter((p) => (field === ANY || p.faculty === field) && (award === ANY || p.award === award));
  const linkedScholarships = new Set([...savedPrograms, ...goalPrograms].flatMap((p) => p.scholarshipIds));
  const deadlines = upcoming(
    [
      ...savedPrograms.map((p) => ({ id: p.id, title: p.title, date: p.deadline, kind: 'Application' })),
      ...cc.scholarships.filter((x) => linkedScholarships.has(x.id)).map((x) => ({ id: x.id, title: x.title, date: x.deadline, kind: 'Scholarship' })),
      ...cc.events.map((e) => ({ id: e.id, title: e.title, date: e.date, kind: e.kind })),
      ...saves.actions.filter((a) => !a.done).map((a) => ({ id: a.id, title: a.text, date: a.due, kind: 'My action' })),
    ],
    today,
    6,
  );

  // Career steps live in My Plan's Career Path, not a separate roadmap.
  const plan = (text: string, due: string, source: StepSource) => addCareerStep(saves.actions, text, due, source);
  const book = (slot: Slot, about: string = topic) => {
    if (served) return counseling.credits > 0 ? served.book(slot.id, about) : toast('You already have a session coming. You can book another after it.');
    const r = bookSession(counseling, slot, about);
    if (!r.ok) return toast(r.reason === 'taken' ? 'That time was just taken. Pick another.' : 'No included sessions left. You can book a paid session.');
    setCounseling(r.next);
    toast('Session booked. Your counselor will see your topic, not your grades.');
  };
  /** Moves a session to another time: free a day or more ahead, otherwise it uses a new session. */
  const reschedule = (id: string, slot: Slot) => {
    const old = counseling.sessions.find((b) => b.id === id);
    if (served) return served.book(slot.id, old?.topic ?? topic, id);
    const freed = cancelSession(counseling, id, nowLocal());
    const r = bookSession(freed.next, slot, old?.topic ?? topic);
    if (!r.ok) return toast(r.reason === 'taken' ? 'That time was just taken. Pick another.' : 'Less than a day’s notice and no sessions left, so this can’t be moved.');
    setCounseling(r.next);
    toast(freed.refunded ? 'Session moved.' : 'Session moved. With less than a day’s notice, it used another session.');
  };
  const cancel = (id: string) => {
    if (served) return served.cancel(id);
    const r = cancelSession(counseling, id, nowLocal());
    setCounseling(r.next);
    toast(r.refunded ? 'Session cancelled. Your session credit is back.' : 'Session cancelled. Less than a day’s notice, so the credit is used.');
  };

  return {
    cc,
    tab,
    setTab,
    answers,
    setAnswers,
    interests,
    setInterests,
    matches,
    goals,
    goal,
    setGoal: setGoalId,
    stage: stageFocus(cc.learner.level),
    saves,
    toggleCareer,
    toggleProgram,
    toggleAction,
    career: cc.careers.find((c) => c.id === careerId),
    strength: (id: string) => {
      const c = cc.careers.find((x) => x.id === id);
      return c ? matchStrength(c, scored) : 0;
    },
    areaScores: areaMatches(cc.careers, scored).map((a) => ({ ...a, label: cc.areas.find((x) => x.id === a.area)?.label ?? a.area })),
    progress,
    assessed,
    step,
    stepAt,
    steps: STEPS,
    startAssessment: () => setStep('interests'),
    next,
    back,
    canNext: step ? canContinue(step, answers, prefs) : false,
    prefs,
    setPrefs,
    profile: careerProfile(answers, prefs),
    view,
    setView,
    query,
    setQuery: (q: string) => {
      setQuery(q);
      setDraft(q);
      setPage(1);
    },
    draft,
    setDraft,
    search: () => {
      setQuery(draft);
      setPage(1);
    },
    area,
    setArea,
    picks,
    pick: (patch: Partial<typeof picks>) => {
      setPicks({ ...picks, ...patch });
      setPage(1);
    },
    /** The subject a link asked for, while it still is what is shown. */
    asked: subject && (!picks.subject || picks.subject.toLowerCase() === subject.toLowerCase()) ? { subject, linked: Boolean(picks.subject) } : null,
    clearExplorer: () => {
      if (subject) router.setParams({ subject: undefined });
      setQuery('');
      setDraft('');
      setAreaState(null);
      setPicks({});
      setPage(1);
    },
    sort,
    setSort,
    grid,
    setGrid,
    howTo,
    setHowTo,
    found,
    careerPage: paginate(found, page),
    setPage,
    featured: matches[0].career,
    subjects,
    environments: [...new Set(cc.careers.flatMap((c) => c.environments))].sort(),
    industries: [...new Set(cc.careers.map((c) => c.field))].sort(),
    openCareer,
    program: cc.programs.find((p) => p.id === programId),
    openProgram,
    uni,
    status,
    fit,
    scholarshipsFor,
    goalPrograms,
    savedPrograms,
    fields,
    field,
    setField,
    award,
    setAward,
    programs,
    deadlines,
    plan,
    counseling,
    topic,
    setTopic,
    openPlan: () => router.push('/learn/plan?tab=career' as Href),
    book,
    reschedule,
    cancel,
    /** Counselling comes from the API: no price, ratings or bought sessions to show. */
    served: !!served,
    now: nowLocal(),
    today,
  };
}
export type Compass = ReturnType<typeof useCompass>;

/** Saves the learner's Career Compass whenever what they keep in it changes. */
export function useKeep(keeper: CompassKeeper | undefined, now: Parameters<typeof mineOf>[0]) {
  const mine = mineOf(now);
  const body = JSON.stringify(mine);
  const last = useRef(body);
  useEffect(() => {
    if (!keeper || body === last.current) return;
    last.current = body;
    if (wasPutBack()) return;
    keeper.save(mine);
    // `mine` is `body` parsed; `body` alone says when it changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keeper, body]);
}
