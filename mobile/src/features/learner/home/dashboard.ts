/**
 * The learner's home (/) as the design draws it, desktop and phone alike. The sample build passes the
 * design's sample (mock/learner-dashboard.ts); the real build maps it from the API. Whatever Maple
 * can't count yet is null or empty, and the views leave it out.
 */
import type { Href } from 'expo-router';

import type { Picture } from '@/components/picture';
import type { IconName } from '@/lib/icons';
import type { WorkState } from '@/lib/learning/work';

export interface DashboardWork {
  id: string;
  title: string;
  /** "Due Fri, 4 Dec", or null for open-ended or handed-in work. */
  due: string | null;
  state: WorkState;
  href: Href;
}

export interface DashboardLive {
  title: string;
  day: string;
  time: string;
  teacher: string;
  /** The live class can be joined now (or soon); otherwise Join opens the schedule. */
  href: Href;
}

export interface DashboardSubject {
  subject: string;
  /** Out of 100. */
  score: number;
}

export interface DashboardReading {
  title: string;
  subject: string;
  topic: string;
  /** Out of 100. */
  percent: number;
  cover: Picture | null;
  href: Href;
}

export interface DashboardRecorded {
  id: string;
  title: string;
  subject: string;
  level: string;
  /** "18:24" */
  length: string;
  picture: Picture | null;
  href: Href;
}

export interface DashboardNotice {
  id: string;
  title: string;
  detail: string;
  /** "2h ago" */
  ago: string;
  icon: IconName;
  href: Href;
}

export interface LearnerDashboard {
  /** "WEDNESDAY, 2 DECEMBER" */
  date: string;
  /** "Good morning, Daniel" */
  greeting: string;
  hero: Picture | null;
  /** The term average, out of 100, or null until a subject is marked. */
  progress: number | null;
  /** "+4% this week", or null when Maple can't tell. */
  progressDelta: string | null;
  toDo: number;
  marked: number;
  /** Live classes still to come this week. */
  upcoming: number;
  /** The first few pieces of work: to do first, then handed in, then marked. */
  work: readonly DashboardWork[];
  live: DashboardLive | null;
  liveArt: Picture | null;
  subjects: readonly DashboardSubject[];
  reading: DashboardReading | null;
  /** The term average the learner aims for, out of 100, or null until they set one. */
  goal: number | null;
  streak: { days: number; today: boolean };
  notices: readonly DashboardNotice[];
  recorded: readonly DashboardRecorded[];
  /** The picture beside the phone's assignments. */
  workArt: Picture | null;
  /** The latest achievement, or null when Maple has none to show. */
  achievement: { title: string; detail: string } | null;
}
