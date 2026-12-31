import { canOpen, type Who } from './roles';

const who = (portals: Who['portals'], schoolRoles: string[] = [], institution = false, seesFinances = false): Who => ({ portals, schoolRoles, institution, seesFinances });
const learner = who(['learner']);
const teacher = who(['teacher'], ['subject_teacher']);
const bursar = who(['school', 'teacher'], ['registrar'], false, true);
const registrar = who(['school', 'teacher'], ['registrar']);
const head = who(['school', 'teacher'], ['headteacher'], false, true);
const classTeacher = who(['school', 'teacher'], ['class_teacher']);

describe('which pages a role may open', () => {
  it("opens any school's public network profile for everyone, while the school's own network page stays the school's", () => {
    expect(canOpen('/network/schools/greenhill', learner)).toBe(true);
    expect(canOpen('/network/schools', learner)).toBe(true);
    expect(canOpen('/network/school', learner)).toBe(false);
    expect(canOpen('/network/school', head)).toBe(true);
  });

  test('each portal’s own area is closed to accounts without that portal', () => {
    expect(canOpen('/learn/plan', learner)).toBe(true);
    expect(canOpen('/teach/studio', learner)).toBe(false);
    expect(canOpen('/admin/rosters', learner)).toBe(false);
    expect(canOpen('/family/attendance', learner)).toBe(false);
    expect(canOpen('/command/overview', head)).toBe(false);
    expect(canOpen('/command/overview', who(['command']))).toBe(true);
    expect(canOpen('/learn/plan', teacher)).toBe(false);
  });

  test('shared pages open for everyone: classes, the library, messages, home', () => {
    for (const path of ['/', '/learn/live', '/learn/library', '/learn/library/maths', '/messages', '/inbox']) {
      expect(canOpen(path, teacher)).toBe(true);
      expect(canOpen(path, who(['parent']))).toBe(true);
    }
  });

  test('a teacher previews their own course and lesson as a learner sees them, and nothing else of a learner’s', () => {
    for (const path of ['/learn/course', '/learn/lesson?id=3&course=2']) {
      expect(canOpen(path, teacher)).toBe(true);
      expect(canOpen(path, who(['parent']))).toBe(false);
    }
    expect(canOpen('/learn/lessons', teacher)).toBe(false);
  });

  test('school pages follow the API’s role groups', () => {
    expect(canOpen('/admin/finance/fees', bursar)).toBe(true);
    expect(canOpen('/admin/finance/accounting?tab=Accounts%20Payable', bursar)).toBe(true);
    expect(canOpen('/admin/finance/chart-of-accounts', bursar)).toBe(true);
    expect(canOpen('/admin/finance/journal-entries', bursar)).toBe(true);
    expect(canOpen('/admin/subscription', bursar)).toBe(true);
    expect(canOpen('/admin/finance/fees', classTeacher)).toBe(false);
    expect(canOpen('/admin/finance/fees', registrar)).toBe(false);
    expect(canOpen('/admin/school-profile', registrar)).toBe(true);
    expect(canOpen('/admin/subscription', head)).toBe(true);
    expect(canOpen('/admin/subscription', classTeacher)).toBe(false);
    expect(canOpen('/admin/admissions', bursar)).toBe(true);
    expect(canOpen('/admin/settings', bursar)).toBe(false);
    expect(canOpen('/admin/settings', head)).toBe(true);
    expect(canOpen('/admin/rosters', classTeacher)).toBe(true);
    // How every teacher's lessons are going is for the school's leaders.
    expect(canOpen('/admin/lessons', head)).toBe(true);
    expect(canOpen('/admin/lessons', who(['school', 'teacher'], ['dos']))).toBe(true);
    expect(canOpen('/admin/lessons', registrar)).toBe(false);
    expect(canOpen('/admin/lessons', classTeacher)).toBe(false);
  });

  test('an institution account setting its school up opens every school page but the money', () => {
    expect(canOpen('/admin/settings', who(['school'], [], true))).toBe(true);
    expect(canOpen('/admin/finance/ledger', who(['school'], [], true))).toBe(false);
  });

  test('library and counselling staff open the staff pages and none of the money', () => {
    for (const role of ['librarian', 'counselor']) {
      const person = who(['school', 'teacher'], [role]);
      expect(canOpen('/admin/library', person)).toBe(true);
      expect(canOpen('/admin/scan', person)).toBe(true);
      expect(canOpen('/admin/finance/fees', person)).toBe(false);
    }
  });
});
