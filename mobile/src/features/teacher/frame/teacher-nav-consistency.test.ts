import fs from 'node:fs';
import path from 'node:path';

import {
  CALENDAR_TABS,
  DEFAULT_GROW_NAV,
  LIVE_TABS,
  TABS,
  TEACHER_MAIN_NAV,
  TEACHER_SEARCH_TARGETS,
} from '@/features/teacher/frame/TeacherFrame';
import { TEACHER_PHONE_TABS } from '@/features/teacher/frame/TeacherTabBar';
import { activeKey, navFor } from '@/lib/navigation';
import { assignmentBuilder } from '@/mock/teacher-assignment-new';
import { attendanceRegister } from '@/mock/teacher-attendance';
import { teacherCalendar } from '@/mock/teacher-calendar';
import { classSpacesManager } from '@/mock/teacher-class-spaces';
import { masteryHeatmap } from '@/mock/teacher-learners';
import { studioNew } from '@/mock/teacher-studio';

const APP_DIR = path.resolve(__dirname, '../../../app/(app)');
const TEACH_APP_DIR = path.join(APP_DIR, 'teach');

const ALL_TEACHER_PAGES = [
  '/',
  '/messages',
  '/network/teaching',
  '/teach/assignments',
  '/teach/attendance',
  '/teach/calendar',
  '/teach/class-spaces',
  '/teach/course-editor',
  '/teach/earnings',
  '/teach/grading',
  '/teach/host',
  '/teach/learners',
  '/teach/library',
  '/teach/shorts',
  '/teach/storefront',
  '/teach/studio',
  '/teach/verification',
] as const;

/** Sub-routes entered from actions on their parent page (covered by `also` in MENUS.teacher). */
const ACTION_SUB_ROUTES = new Set(['/teach/assignments/new', '/teach/new-session']);

function routeFileExists(href: string): boolean {
  const clean = href.split(/[?#]/, 1)[0].replace(/^\//, '');
  if (!clean) return fs.existsSync(path.join(APP_DIR, 'index.tsx'));
  return (
    fs.existsSync(path.join(APP_DIR, `${clean}.tsx`)) ||
    fs.existsSync(path.join(APP_DIR, clean, 'index.tsx'))
  );
}

function discoverStaticTeachRoutes(dir: string, prefix = '/teach'): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('[')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...discoverStaticTeachRoutes(full, `${prefix}/${entry.name}`));
    } else if (entry.name.endsWith('.tsx')) {
      const stem = entry.name.replace(/\.tsx$/, '');
      const route = stem === 'index' ? prefix : `${prefix}/${stem}`;
      if (!ACTION_SUB_ROUTES.has(route)) out.push(route);
    }
  }
  return out.sort();
}

describe('Teacher sidebar, top bar, and phone tab navigation consistency', () => {
  it('links every Teacher menu item, top-bar tab, grow sidebar item, phone tab, and local sideNav to a real route', () => {
    const dests: { source: string; label: string; dest: string }[] = [
      ...navFor('teacher', false).map((i) => ({ source: 'MENUS.teacher (live)', label: i.label, dest: i.href })),
      ...navFor('teacher', true).map((i) => ({ source: 'MENUS.teacher (mock)', label: i.label, dest: i.href })),
      ...TABS.map((t) => ({ source: 'TeacherTopBar TABS', label: t.label, dest: String(t.go) })),
      ...CALENDAR_TABS.map((t) => ({ source: 'TeacherTopBar CALENDAR_TABS', label: t.label, dest: String(t.go) })),
      ...LIVE_TABS.map((t) => ({ source: 'TeacherTopBar LIVE_TABS', label: t.label, dest: String(t.go) })),
      ...TEACHER_MAIN_NAV.map((i) => ({ source: 'TEACHER_MAIN_NAV', label: i.label, dest: String(i.go) })),
      ...DEFAULT_GROW_NAV.map((i) => ({ source: 'DEFAULT_GROW_NAV', label: i.label, dest: String(i.go) })),
      ...TEACHER_SEARCH_TARGETS.map((i) => ({ source: 'TEACHER_SEARCH_TARGETS', label: i.label, dest: String(i.go) })),
      ...TEACHER_PHONE_TABS.map((t) => ({ source: 'TEACHER_PHONE_TABS', label: t.label, dest: String(t.href) })),
      ...studioNew.nav.map((i) => ({ source: 'studioNew.nav', label: i.label, dest: String(i.go) })),
      ...teacherCalendar.nav.map((i) => ({ source: 'teacherCalendar.nav', label: i.label, dest: String(i.go) })),
      ...classSpacesManager.sideNav.map((i) => ({ source: 'classSpacesManager.sideNav', label: i.label, dest: String(i.go) })),
      ...assignmentBuilder.sideNav.map((i) => ({ source: 'assignmentBuilder.sideNav', label: i.label, dest: String(i.go) })),
      ...attendanceRegister.sideNav.map((i) => ({ source: 'attendanceRegister.sideNav', label: i.label, dest: String(i.go) })),
      ...masteryHeatmap.sideNav.map((i) => ({ source: 'masteryHeatmap.sideNav', label: i.label, dest: String(i.go) })),
    ];

    const broken = dests
      .filter((d) => d.dest !== 'analytics' && !routeFileExists(d.dest))
      .map((d) => `${d.source}: ${d.label} -> ${d.dest}`);
    expect(broken).toEqual([]);
  });

  it('reaches every static Teacher page from live MENUS.teacher, TeacherGrowSideNav, and TeacherTopBar search', () => {
    const discoveredTeach = discoverStaticTeachRoutes(TEACH_APP_DIR);
    const expectedTeach = ALL_TEACHER_PAGES.filter((p) => p.startsWith('/teach/')).sort();
    expect(discoveredTeach).toEqual(expectedTeach);

    const liveMenu = navFor('teacher', false);
    const liveMenuHrefs = new Set(liveMenu.flatMap((i) => [i.href, ...(i.also ?? [])]));
    const growSideHrefs = new Set([...TEACHER_MAIN_NAV, ...DEFAULT_GROW_NAV].map((i) => String(i.go)));
    const searchHrefs = new Set(TEACHER_SEARCH_TARGETS.map((i) => String(i.go)));

    for (const page of ALL_TEACHER_PAGES) {
      expect(liveMenuHrefs.has(page)).toBe(true);
      expect(growSideHrefs.has(page)).toBe(true);
      expect(searchHrefs.has(page)).toBe(true);
      expect(activeKey(liveMenu, page)).toBeTruthy();
    }
  });

  it('keeps Classes and Assignments links consistent across top bar, grow sidebar, phone tabs, and live shell menu', () => {
    for (const tabSet of [TABS, CALENDAR_TABS, LIVE_TABS]) {
      expect(tabSet.find((t) => t.label === 'Classes')?.go).toBe('/teach/class-spaces');
      expect(tabSet.find((t) => t.label === 'Assignments')?.go).toBe('/teach/assignments');
    }
    expect(TEACHER_MAIN_NAV.find((i) => i.label === 'Classes')?.go).toBe('/teach/class-spaces');
    expect(TEACHER_MAIN_NAV.find((i) => i.label === 'Assignments')?.go).toBe('/teach/assignments');
    expect(TEACHER_PHONE_TABS.find((t) => t.label === 'Classes')?.href).toBe('/teach/class-spaces');
    expect(TEACHER_PHONE_TABS.find((t) => t.label === 'Assignments')?.href).toBe('/teach/assignments');
    expect(navFor('teacher', false).find((i) => i.label === 'Classes')?.href).toBe('/teach/class-spaces');
    expect(navFor('teacher', false).find((i) => i.label === 'Assignments')?.href).toBe('/teach/assignments');
    expect(navFor('teacher', false).find((i) => i.label === 'Library')?.href).toBe('/teach/library');
  });
});
