import type { Href } from 'expo-router';

import type { Picture } from '@/components/picture';
import { Maple } from '@/constants/maple';
import type { IconName } from '@/lib/icons';

import { resolveSiteAsset } from './settings/settings-data';

export interface ParentChildSubject {
  id: string;
  subject: string;
  score: string;
  delta: string;
  color: string;
  bg: string;
  icon: IconName;
}

export interface ParentUpcomingActivity {
  id: string;
  dow: string;
  date: string;
  title: string;
  time: string;
  dotColor: string;
  rightIcon: IconName;
  rightColor: string;
  rightBg: string;
  href: Href;
}

export interface ParentRecentWork {
  id: string;
  title: string;
  subject: string;
  status: 'Graded' | 'Submitted';
  score: string;
  iconColor: string;
  iconBg: string;
  href: Href;
}

export interface ParentAchievementItem {
  id: string;
  title: string;
  sub: string;
  icon: IconName;
  color: string;
  bg: string;
}

export interface ParentChildProfile {
  id: string;
  tabName: string;
  tabGrade: string;
  firstName: string;
  fullName: string;
  grade: string;
  school: string;
  gradeAndSchool: string;
  claimSource: 'QR Code Claim' | 'Platform Login Claim' | string;
  claimToken: string;
  admissionNo: string;
  avatar: Picture;
  heroPhoto: Picture;
  statusBadge: string;
  weekSummaryTitle: string;
  weekSummaryBody: string;
  overallCompletion: number;
  achievementsCount: number;
  weeklyDelta: string;
  subjects: readonly ParentChildSubject[];
  teacherMessage: {
    heading: string;
    teacherName: string;
    teacherRole: string;
    avatar: Picture;
    duration: string;
    quote: string;
  };
  upcomingActivities: readonly ParentUpcomingActivity[];
  recentWork: readonly ParentRecentWork[];
  achievements: readonly ParentAchievementItem[];
  homeTips: {
    subtitle: string;
    items: readonly string[];
  };
  continueReading: {
    title: string;
    meta: string;
    progress: number;
    percentLabel: string;
    thumb: Picture;
  };
  completedReading: readonly {
    id: string;
    title: string;
    meta: string;
    thumb: Picture;
  }[];
}

export interface ParentHomeNavItem {
  label: string;
  icon: IconName;
  href: Href;
  badge?: number;
}

export interface ParentHomeQuickLink {
  id: string;
  label: string;
  icon: IconName;
  color: string;
  bg: string;
  href: Href;
}

export interface ParentHomeData {
  weekRange: string;
  unreadNotifications: number;
  sidebarBooksArt: Picture;
  heroBooksArt: Picture;
  nav: readonly ParentHomeNavItem[];
  quickLinks: readonly ParentHomeQuickLink[];
  childrenProfiles: readonly ParentChildProfile[];
  claimableChild: ParentChildProfile;
}

export interface ParentHomeLive {
  onClaimChild: (token: string) => void;
}

export interface ApiHomeChildProfile {
  id: string;
  tabName: string;
  tabGrade: string;
  firstName: string;
  fullName: string;
  grade: string;
  school: string;
  gradeAndSchool: string;
  claimSource: string;
  claimToken: string;
  admissionNo: string;
  avatar: string;
  heroPhoto: string;
  statusBadge: string;
  weekSummaryTitle: string;
  weekSummaryBody: string;
  overallCompletion: number;
  achievementsCount: number;
  weeklyDelta: string;
  subjects: { id: string; subject: string; score: string; delta: string; color: string; bg: string; icon: string }[];
  teacherMessage: {
    heading: string;
    teacherName: string;
    teacherRole: string;
    avatar: string;
    duration: string;
    quote: string;
  };
  upcomingActivities: {
    id: string;
    dow: string;
    date: string;
    title: string;
    time: string;
    dotColor: string;
    rightIcon: string;
    rightColor: string;
    rightBg: string;
    href: string;
  }[];
  recentWork: {
    id: string;
    title: string;
    subject: string;
    status: string;
    score: string;
    iconColor: string;
    iconBg: string;
    href: string;
  }[];
  achievements: { id: string; title: string; sub: string; icon: string; color: string; bg: string }[];
  homeTips: { subtitle: string; items: string[] };
  continueReading: { title: string; meta: string; progress: number; percentLabel: string; thumb: string };
  completedReading: { id: string; title: string; meta: string; thumb: string }[];
}

export interface ApiParentHomeResponse {
  week_range: string;
  unread_notifications: number;
  sidebar_books_art: string;
  hero_books_art: string;
  children_profiles: ApiHomeChildProfile[];
  claimable_child?: ApiHomeChildProfile | null;
}

export const PARENT_HOME_NAV: readonly ParentHomeNavItem[] = [
  { label: 'Home', icon: 'home', href: '/' as Href },
  { label: 'Classes', icon: 'book', href: '/learn/live' as Href },
  { label: 'Assignments', icon: 'clipboard', href: '/learn/assignments' as Href, badge: 3 },
  { label: 'Tests & Quizzes', icon: 'sparkle', href: '/learn/paper' as Href },
  { label: 'Projects', icon: 'folder', href: '/learn/projects' as Href },
  { label: 'Progress', icon: 'chart', href: '/learn/progress' as Href },
  { label: 'Results', icon: 'trophy', href: '/learn/passport' as Href },
  { label: 'Library', icon: 'book', href: '/learn/library' as Href },
  { label: 'Live Classes', icon: 'calendar', href: '/learn/live' as Href },
  { label: 'Live Tutoring', icon: 'mic', href: '/learn/live' as Href },
  { label: 'My Teachers', icon: 'people', href: '/messages' as Href },
  { label: 'Messages', icon: 'mail', href: '/messages' as Href, badge: 2 },
  { label: 'Settings', icon: 'settings', href: '/family/settings' as Href },
];

export const PARENT_HOME_QUICK_LINKS: readonly ParentHomeQuickLink[] = [
  { id: 'ql1', label: 'My Classes', icon: 'people', color: Maple.blue, bg: Maple.blueSoft, href: '/learn/live' as Href },
  { id: 'ql2', label: 'Assignments', icon: 'clipboard', color: Maple.warning, bg: Maple.warningSoft, href: '/learn/assignments' as Href },
  { id: 'ql3', label: 'Tests &\nQuizzes', icon: 'sparkle', color: Maple.blue, bg: Maple.blueSoft, href: '/learn/paper' as Href },
  { id: 'ql4', label: 'Projects', icon: 'folder', color: Maple.successText, bg: Maple.successSoft, href: '/learn/projects' as Href },
  { id: 'ql5', label: 'Results', icon: 'chart', color: Maple.successText, bg: Maple.successSoft, href: '/learn/passport' as Href },
  { id: 'ql6', label: 'Library', icon: 'book', color: Maple.blue, bg: Maple.blueSoft, href: '/learn/library' as Href },
  { id: 'ql7', label: 'Live Classes', icon: 'video', color: Maple.blueHover, bg: Maple.blueSoft, href: '/learn/live' as Href },
  { id: 'ql8', label: 'Live Tutoring', icon: 'mic', color: Maple.blue, bg: Maple.blueSoft, href: '/learn/live' as Href },
];

function mapProfile(c: ApiHomeChildProfile, apiUrl: string): ParentChildProfile {
  return {
    id: c.id,
    tabName: c.tabName,
    tabGrade: c.tabGrade,
    firstName: c.firstName,
    fullName: c.fullName,
    grade: c.grade,
    school: c.school,
    gradeAndSchool: c.gradeAndSchool,
    claimSource: c.claimSource,
    claimToken: c.claimToken,
    admissionNo: c.admissionNo,
    avatar: resolveSiteAsset(c.avatar, apiUrl),
    heroPhoto: resolveSiteAsset(c.heroPhoto, apiUrl),
    statusBadge: c.statusBadge,
    weekSummaryTitle: c.weekSummaryTitle,
    weekSummaryBody: c.weekSummaryBody,
    overallCompletion: c.overallCompletion,
    achievementsCount: c.achievementsCount,
    weeklyDelta: c.weeklyDelta,
    subjects: (c.subjects ?? []).map((s) => ({
      ...s,
      icon: (s.icon || 'book') as IconName,
    })),
    teacherMessage: {
      ...c.teacherMessage,
      avatar: resolveSiteAsset(c.teacherMessage.avatar, apiUrl),
    },
    upcomingActivities: (c.upcomingActivities ?? []).map((a) => ({
      ...a,
      rightIcon: (a.rightIcon || 'calendar') as IconName,
      href: (a.href || '/learn/live') as Href,
    })),
    recentWork: (c.recentWork ?? []).map((w) => ({
      ...w,
      status: w.status === 'Graded' ? 'Graded' : 'Submitted',
      href: (w.href || '/learn/assignments') as Href,
    })),
    achievements: (c.achievements ?? []).map((a) => ({
      ...a,
      icon: (a.icon || 'star') as IconName,
    })),
    homeTips: c.homeTips,
    continueReading: {
      ...c.continueReading,
      thumb: resolveSiteAsset(c.continueReading.thumb, apiUrl),
    },
    completedReading: (c.completedReading ?? []).map((b) => ({
      ...b,
      thumb: resolveSiteAsset(b.thumb, apiUrl),
    })),
  };
}

export function adaptParentHome(api: ApiParentHomeResponse, apiUrl: string): ParentHomeData {
  const profiles = (api.children_profiles ?? []).map((c) => mapProfile(c, apiUrl));
  const claimable = api.claimable_child ? mapProfile(api.claimable_child, apiUrl) : profiles[0];
  return {
    weekRange: api.week_range || '20 – 26 Oct 2026',
    unreadNotifications: api.unread_notifications ?? 0,
    sidebarBooksArt: resolveSiteAsset(api.sidebar_books_art, apiUrl),
    heroBooksArt: resolveSiteAsset(api.hero_books_art, apiUrl),
    nav: PARENT_HOME_NAV,
    quickLinks: PARENT_HOME_QUICK_LINKS,
    childrenProfiles: profiles,
    claimableChild: claimable,
  };
}
