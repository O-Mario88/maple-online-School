/**
 * Which pages a role may open. Each portal owns an area (/learn, /teach, /admin, /family,
 * /command); school pages also follow the Go API's role groups (internal/roles), so a menu never
 * offers a page the API would refuse. Menus are filtered with this, and the app shell shows
 * "not for your role" if someone opens such a page directly.
 */
import type { Portal } from '@/lib/navigation';

// Mirrors api/internal/roles and api/internal/schoolperm/catalogue.go.
const LEADERS = ['director', 'headteacher', 'deputy', 'dos', 'exam_officer', 'ict_admin'];
const TEACHERS = ['class_teacher', 'subject_teacher', 'librarian', 'counselor'];
const FINANCE = ['director', 'headteacher', 'deputy', 'registrar', 'bursar', 'assistant_bursar', 'accounts_clerk', 'accountant'];
const STAFF = [...LEADERS, ...TEACHERS, ...FINANCE];
const ADMISSIONS = [...LEADERS, 'registrar'];

export interface Who {
  /** The portals the account may use (portalsFor). */
  portals: readonly Portal[];
  /** Active school membership roles. */
  schoolRoles: readonly string[];
  /** The school's own account (role "institution"): every school page. */
  institution: boolean;
}

/** Pages under another portal's area that every portal uses: Classes and the one Library. */
const SHARED = ['/learn/live', '/learn/library'];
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
  ['/admin/finance/', FINANCE],
  ['/admin/subscription', FINANCE],
  ['/admin/admissions', ADMISSIONS],
  ['/admin/exam-applications', ADMISSIONS],
  ['/admin/exam-centre', ADMISSIONS],
  ['/admin/exam-visits', ADMISSIONS],
  ['/admin/settings', LEADERS],
  ['/admin/onboarding', LEADERS],
  ['/admin/growth', LEADERS],
  ['/admin/school-profile', LEADERS],
  ['/admin/recruitment', ADMISSIONS],
  ['/admin/school-prospectus', ADMISSIONS],
  ['/admin/community', LEADERS],
  ['/network/school', LEADERS],
];

const under = (path: string, prefix: string) => path === prefix.replace(/\/$/, '') || path.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`) || path === prefix;

export function canOpen(path: string, who: Who): boolean {
  const clean = path.split(/[?#]/, 1)[0];
  if (SHARED.some((p) => under(clean, p))) return true;
  // Whole path segments only: /network/school is the school's page, /network/schools/… anyone's to read.
  const area = AREAS.find(([prefix]) => under(clean, prefix));
  if (!area) return true;
  if (!who.portals.includes(area[1])) return false;
  if (area[1] !== 'school' || who.institution) return true;
  const rule = SCHOOL_PAGES.find(([p]) => under(clean, p));
  const allowed = rule ? rule[1] : STAFF;
  return who.schoolRoles.some((r) => allowed.includes(r));
}
