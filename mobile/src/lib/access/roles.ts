/**
 * Which pages a role may open. Each portal owns an area (/learn, /teach, /admin, /family,
 * /command); school pages also follow the Go API's role groups (internal/roles), so a menu never
 * offers a page the API would refuse. Menus are filtered with this, and the app shell shows
 * "not for your role" if someone opens such a page directly.
 */
import type { Portal } from '@/lib/navigation';

// Mirrors api/internal/roles and api/internal/schoolperm/catalogue.go.
const LEADERS = ['headteacher', 'deputy', 'dos', 'exam_officer', 'ict_admin'];
const TEACHERS = ['class_teacher', 'subject_teacher', 'librarian', 'counselor'];
const ADMISSIONS = [...LEADERS, 'registrar'];
const STAFF = [...ADMISSIONS, ...TEACHERS];
/** Who runs the school's Maple plan: the two who choose it and the registrar who pays its bills. */
const BILLING = ['headteacher', 'deputy', 'registrar'];
/** The school's money: the API decides who sees it from their finance position, not their school role alone. */
const FINANCE_AREA = '/admin/finance/';

/** Whether a membership role is one of a school's staff, rather than a learner's place. */
export const isSchoolStaff = (role: string): boolean => STAFF.includes(role);

export interface Who {
  /** The portals the account may use (portalsFor). */
  portals: readonly Portal[];
  /** Active school membership roles. */
  schoolRoles: readonly string[];
  /** An institution account with no place at a school yet: every school page but the money, to set the school up. */
  institution: boolean;
  /** An active membership whose finances the API lets them read (sees_finances). */
  seesFinances: boolean;
  /** An active membership at a school where they keep counselling sessions (counsels). */
  counsels?: boolean;
}

/** The school's Counselling page, which its counsellors open too, whatever portal their account has. */
const COUNSELLING = '/admin/counselling';

/** Pages under another portal's area that every portal uses: Classes and the one Library. */
const SHARED = ['/learn/live', '/learn/library'];
/** A learner's course and lesson, which a teacher opens to see their own as a learner would (audit A99). */
const PREVIEWS = ['/learn/course', '/learn/lesson'];
const AREAS: readonly [string, Portal][] = [
  ['/command/', 'command'],
  ['/network/school', 'school'],
  ['/admin/', 'school'],
  ['/teach/', 'teacher'],
  ['/family/', 'parent'],
  ['/learn/', 'learner'],
];
/** School pages that need a role group, most specific first; other school pages need any staff role. */
const SCHOOL_PAGES: readonly [string, readonly string[]][] = [
  ['/admin/subscription', BILLING],
  ['/admin/admissions', ADMISSIONS],
  ['/admin/exam-applications', ADMISSIONS],
  ['/admin/exam-visits', ADMISSIONS],
  ['/admin/settings', LEADERS],
  ['/admin/onboarding', LEADERS],
  ['/admin/growth', LEADERS],
  ['/admin/lessons', LEADERS],
  ['/admin/school-profile', ADMISSIONS],
  ['/admin/recruitment', ADMISSIONS],
  ['/admin/school-prospectus', ADMISSIONS],
  ['/admin/community', LEADERS],
  ['/network/school', LEADERS],
];

const under = (path: string, prefix: string) => path === prefix.replace(/\/$/, '') || path.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`) || path === prefix;

export function canOpen(path: string, who: Who): boolean {
  const clean = path.split(/[?#]/, 1)[0];
  if (SHARED.some((p) => under(clean, p))) return true;
  if (who.portals.includes('teacher') && PREVIEWS.includes(clean)) return true;
  // Whole path segments only: /network/school is the school's page, /network/schools/… anyone's to read.
  const area = AREAS.find(([prefix]) => under(clean, prefix));
  if (!area) return true;
  if (who.counsels && under(clean, COUNSELLING)) return true;
  if (!who.portals.includes(area[1])) return false;
  if (area[1] !== 'school') return true;
  if (under(clean, FINANCE_AREA)) return who.seesFinances;
  if (who.institution) return true;
  const rule = SCHOOL_PAGES.find(([p]) => under(clean, p));
  const allowed = rule ? rule[1] : STAFF;
  return who.schoolRoles.some((r) => allowed.includes(r));
}
