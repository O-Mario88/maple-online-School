/** What each role sees first. Titles follow the five experiences in the product strategy. */
export interface RoleHome {
  title: string;
  subtitle: string;
}

const HOMES: Readonly<Record<string, RoleHome>> = {
  student: { title: 'My Learning', subtitle: 'Today’s priorities, assignments and feedback' },
  teacher: { title: 'My Classroom', subtitle: 'Your schedule, marking and learners who need you' },
  parent: { title: 'My Children', subtitle: 'Progress, attendance and how to help at home' },
  institution: { title: 'School Command Centre', subtitle: 'Academic, operational and financial health' },
  admin: { title: 'Platform Command Centre', subtitle: 'Schools, adoption and platform health' },
};

const FALLBACK = HOMES.student;

export function homeFor(role: string): RoleHome {
  return HOMES[role] ?? FALLBACK;
}

/** School roles that can set and mark work. Matches the Go API's staff roles. */
const STAFF_ROLES = new Set([
  'headteacher', 'deputy', 'dos', 'exam_officer', 'ict_admin', 'registrar',
  'class_teacher', 'subject_teacher', 'librarian', 'counselor',
]);

interface MembershipLike {
  role: string;
  status: string;
}

/** Leadership roles that can publish report cards. Matches the Go API's roles.Leaders. */
const LEADER_ROLES = new Set(['headteacher', 'deputy', 'dos', 'exam_officer', 'ict_admin']);

/** Whether the person leads at least one school. */
export function isLeader(memberships: readonly MembershipLike[]): boolean {
  return memberships.some((m) => m.status === 'active' && LEADER_ROLES.has(m.role));
}

/** Whether the person teaches or leads in at least one school. */
export function isStaff(memberships: readonly MembershipLike[]): boolean {
  return memberships.some((m) => m.status === 'active' && STAFF_ROLES.has(m.role));
}

/** Roles that confirm who belongs to a learner. Matches the Go API's roles.Admissions. */
const ADMISSIONS_ROLES = new Set([...LEADER_ROLES, 'registrar']);

interface SchoolMembership extends MembershipLike {
  institution_id: number;
  institution_name: string;
}

export interface SchoolRef {
  id: number;
  name: string;
}

function schoolsWithRoles(memberships: readonly SchoolMembership[], allowed: ReadonlySet<string>): SchoolRef[] {
  const seen = new Map<number, string>();
  for (const m of memberships) {
    if (m.status === 'active' && allowed.has(m.role)) seen.set(m.institution_id, m.institution_name);
  }
  return [...seen].map(([id, name]) => ({ id, name }));
}

/** Schools where the person can approve or decline parents' links to learners. */
export function admissionsSchools(memberships: readonly SchoolMembership[]): SchoolRef[] {
  return schoolsWithRoles(memberships, ADMISSIONS_ROLES);
}

/**
 * Roles that arrange an alternative such as General Science for a learner, and the only ones who see who it is
 * arranged for. Matches the Go API's roles.Accommodations (docs/curriculum-cbc.md phase 6b).
 */
const ACCOMMODATION_ROLES = new Set(['headteacher', 'deputy', 'dos']);

/** Schools where the person may see and arrange learners' alternatives. */
export function accommodationSchools(memberships: readonly SchoolMembership[]): SchoolRef[] {
  return schoolsWithRoles(memberships, ACCOMMODATION_ROLES);
}

/**
 * Roles that run a school's co-curricular programme and may keep any activity on it. Matches the Go API's
 * roles.CoCurricularLeads (docs/curriculum-ncdc.md section 14, N8a); each activity's patrons keep their own.
 */
const CO_CURRICULAR_ROLES = new Set(['headteacher', 'deputy', 'dos']);

/** Schools whose co-curricular programme the person runs. */
export function coCurricularSchools(memberships: readonly SchoolMembership[]): SchoolRef[] {
  return schoolsWithRoles(memberships, CO_CURRICULAR_ROLES);
}

/**
 * Roles that decide whether a school reviews its library and review what its teachers add. Matches the Go API's
 * roles.LibraryReviewers (docs/curriculum-cbc.md phase 6c).
 */
const LIBRARY_REVIEW_ROLES = new Set(['headteacher', 'deputy', 'dos']);

/** Schools whose library the person reviews. */
export function libraryReviewSchools(memberships: readonly SchoolMembership[]): SchoolRef[] {
  return schoolsWithRoles(memberships, LIBRARY_REVIEW_ROLES);
}

/**
 * Roles that write schemes of work and plan lessons, and those that approve schemes and read every one of their
 * school's. Match the Go API's roles.SchemeWriters and roles.SchemeApprovers (docs/curriculum-cbc.md phase 6d).
 */
const SCHEME_WRITER_ROLES = new Set(['class_teacher', 'subject_teacher', 'headteacher', 'deputy', 'dos']);
const SCHEME_APPROVER_ROLES = new Set(['headteacher', 'deputy', 'dos']);

/** Schools where the person writes schemes of work, and whether they approve them there. */
export function schemeSchools(memberships: readonly SchoolMembership[]): (SchoolRef & { approves: boolean })[] {
  const approves = new Set(schoolsWithRoles(memberships, SCHEME_APPROVER_ROLES).map((s) => s.id));
  return schoolsWithRoles(memberships, SCHEME_WRITER_ROLES).map((s) => ({ ...s, approves: approves.has(s.id) }));
}

/** Schools where the person is on the staff: where they can run the QR scanner. Matches the Go API's roles.Staff. */
export function staffSchools(memberships: readonly SchoolMembership[]): SchoolRef[] {
  return schoolsWithRoles(memberships, STAFF_ROLES);
}

/** Schools the person leads: where they can change the timetable, terms, rooms and report cards. */
/** Roles that keep a school's own library in School admin › Library. Matches the Go API's schoollibrary keepers. */
const LIBRARY_ROLES = new Set([...LEADER_ROLES, 'librarian']);

/** Schools whose library the person keeps. */
export function librarySchools(memberships: readonly SchoolMembership[]): SchoolRef[] {
  return schoolsWithRoles(memberships, LIBRARY_ROLES);
}

export function leaderSchools(memberships: readonly SchoolMembership[]): SchoolRef[] {
  return schoolsWithRoles(memberships, LEADER_ROLES);
}
