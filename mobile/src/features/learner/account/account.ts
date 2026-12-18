/**
 * The learner's account page (/learn/account) as the design's sections draw it, from the sample or
 * from the API: the account (GET /api/v1/learner/account/) and its set-up (the curriculum, class and
 * subjects from /get-started), and the learner's five switches. Real pages leave out the data request
 * until Maple can act on it.
 */
import { choiceOf, type SetupChoice, type Wizard } from '@/features/auth/onboarding/wizard';
import type { components } from '@/lib/api/schema';
import type { MockData } from '@/mock';

type LearnerAccount = components['schemas']['LearnerAccount'];
type SampleAccount = MockData['learner']['learnerAccount'];
export type StudyTimeKey = NonNullable<LearnerAccount['study_time']>;
export type DailyGoal = NonNullable<LearnerAccount['daily_goal_minutes']>;
export type Switches = LearnerAccount['settings'];
export type SwitchKey = keyof Switches;

export interface AccountRecord {
  label: string;
  value: string;
}

export interface AccountSetting {
  key: SwitchKey;
  label: string;
  detail: string;
  on: boolean;
}

export interface AccountView {
  name: string;
  /** The class the learner is in; null until they choose one. */
  grade: string | null;
  grades: readonly string[];
  /** What the school's records hold; the card is left out when there are none. */
  records: readonly AccountRecord[];
  curriculum: string;
  subjects: readonly string[];
  chosen: readonly string[];
  goals: readonly number[];
  goal: number | null;
  studyTimes: readonly string[];
  studyTime: string | null;
  /** Switches the learner can flip; the card is left out when there are none. */
  settings: readonly AccountSetting[];
  canAskForData: boolean;
}

/** The design's switches, in its order, with its words. */
const SWITCHES: readonly { key: SwitchKey; label: string; detail: string }[] = [
  { key: 'low_data', label: 'Low-data mode', detail: 'Audio and whiteboard only in live classes' },
  { key: 'wifi_only_downloads', label: 'Download lessons on Wi-Fi only', detail: 'Saves your mobile data' },
  { key: 'study_reminders', label: 'Study reminders', detail: 'A nudge at your study time' },
  { key: 'squad_leaderboard', label: 'Show me on squad leaderboards', detail: 'Squad mates see your weekly points' },
  { key: 'sms_from_teachers', label: 'Messages from teachers by SMS', detail: 'When you have no internet' },
];

/** Every switch to save, with the one the learner flipped. */
export function settingsWith(current: Switches, key: SwitchKey, on: boolean): Switches {
  return { ...current, [key]: on };
}

export const DAILY_GOALS: readonly DailyGoal[] = [15, 30, 45, 60];

const STUDY_TIMES: readonly { key: StudyTimeKey; label: string }[] = [
  { key: 'before_school', label: 'Before school' },
  { key: 'after_school', label: 'After school' },
  { key: 'evening', label: 'Evening' },
  { key: 'weekends', label: 'Weekends' },
];

/** The API's name for a study time label; null for one Maple doesn't offer. */
export function studyTimeKey(label: string): StudyTimeKey | null {
  return STUDY_TIMES.find((t) => t.label === label)?.key ?? null;
}

function recordsOf(fields: readonly [string, string | null | undefined][]): AccountRecord[] {
  return fields.flatMap(([label, value]) => (value ? [{ label, value }] : []));
}

/** How many classes the profile offers, and how many of them come before the learner's. */
const GRADES_SHOWN = 5;
const GRADES_BEFORE = 1;

/** The classes the profile offers: the one before the learner's, theirs and the next ones, five in all. */
export function gradeWindow(all: readonly string[], current: string | null): readonly string[] {
  const at = current === null ? 0 : Math.max(0, all.indexOf(current));
  const end = Math.min(all.length, Math.max(0, at - GRADES_BEFORE) + GRADES_SHOWN);
  return all.slice(Math.max(0, end - GRADES_SHOWN), end);
}

/** A class as the profile names it: primary classes spelled out ("Primary 6"), senior ones short ("S1"). */
export function gradeLabel(grade: string): string {
  const m = /^P(\d+)$/.exec(grade.trim());
  return m ? `Primary ${m[1]}` : grade;
}

/** Where the learner's set-up sits in the wizard: where they live, their curriculum and class. */
function placeOf(w: Wizard | null) {
  const country = w?.countries[w.start.country];
  const curriculum = w?.curricula[w.start.curriculum];
  return { country, curriculum, cls: curriculum?.classes[w?.start.cls ?? 0] };
}

/** The account from the API with its set-up; hasSetup is false until the learner saves one. */
export function accountFromApi(a: LearnerAccount, w: Wizard | null, hasSetup = true): AccountView {
  const { country, curriculum, cls } = placeOf(w);
  return {
    name: a.full_name,
    grade: hasSetup ? (cls?.name ?? null) : null,
    grades: gradeWindow(curriculum?.classes.map((c) => c.name) ?? [], hasSetup ? (cls?.name ?? null) : null),
    records: recordsOf([
      ['School', a.school],
      ['Learner ID', a.learner_id],
      ['Guardian', a.guardian],
      ['Phone', a.phone],
    ]),
    curriculum: curriculum && country ? `${curriculum.code} · ${country.name}` : '',
    subjects: hasSetup ? (cls?.subjects.map((s) => s.name) ?? []) : [],
    chosen: hasSetup && w ? w.start.subjects : [],
    goals: DAILY_GOALS,
    goal: a.daily_goal_minutes,
    studyTimes: STUDY_TIMES.map((t) => t.label),
    studyTime: STUDY_TIMES.find((t) => t.key === a.study_time)?.label ?? null,
    settings: SWITCHES.map((w) => ({ ...w, on: a.settings[w.key] })),
    canAskForData: false,
  };
}

/** The design's sample account, switches and all. */
export function accountFromSample(s: SampleAccount): AccountView {
  return {
    name: s.profile.name,
    grade: s.profile.grade,
    grades: s.grades,
    records: recordsOf([
      ['School', s.profile.school],
      ['Learner ID', s.profile.learnerId],
      ['Guardian', s.profile.guardian],
      ['Phone', s.profile.phone],
    ]),
    curriculum: s.curriculum,
    subjects: s.subjects,
    chosen: s.chosen,
    goals: s.goals,
    goal: s.goal,
    studyTimes: s.studyTimes,
    studyTime: s.studyTime,
    settings: s.settings.flatMap((x) => {
      const key = SWITCHES.find((w) => w.label === x.label)?.key;
      return key ? [{ ...x, key }] : [];
    }),
    canAskForData: true,
  };
}

/** The set-up to save for a class and subjects: only subjects that class offers; null without a curriculum or a known class. */
export function setupChoiceFor(w: Wizard | null, grade: string, subjects: readonly string[]): SetupChoice | null {
  if (!w) return null;
  const { curriculum } = placeOf(w);
  const cls = curriculum?.classes.findIndex((c) => c.name === grade) ?? -1;
  if (cls < 0) return null;
  return choiceOf(w, { ...w.start, cls, subjects });
}
