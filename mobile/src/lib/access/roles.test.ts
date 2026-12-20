import { canOpen, type Who } from './roles';

const who = (portals: Who['portals'], schoolRoles: string[] = [], institution = false): Who => ({ portals, schoolRoles, institution });
const learner = who(['learner']);
const teacher = who(['teacher'], ['subject_teacher']);
const bursar = who(['school', 'teacher'], ['registrar']);
const head = who(['school', 'teacher'], ['headteacher']);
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

  test('school pages follow the API’s role groups', () => {
    expect(canOpen('/admin/finance/fees', bursar)).toBe(true);
    expect(canOpen('/admin/finance/accounting?tab=Accounts%20Payable', bursar)).toBe(true);
    expect(canOpen('/admin/finance/chart-of-accounts', bursar)).toBe(true);
    expect(canOpen('/admin/finance/journal-entries', bursar)).toBe(true);
    expect(canOpen('/admin/subscription', bursar)).toBe(true);
    expect(canOpen('/admin/finance/fees', classTeacher)).toBe(false);
    expect(canOpen('/admin/subscription', head)).toBe(true);
    expect(canOpen('/admin/subscription', classTeacher)).toBe(false);
    expect(canOpen('/admin/admissions', bursar)).toBe(true);
    expect(canOpen('/admin/settings', bursar)).toBe(false);
    expect(canOpen('/admin/settings', head)).toBe(true);
    expect(canOpen('/admin/rosters', classTeacher)).toBe(true);
  });

  test('the school’s own account opens every school page', () => {
    expect(canOpen('/admin/finance/ledger', who(['school'], [], true))).toBe(true);
    expect(canOpen('/admin/settings', who(['school'], [], true))).toBe(true);
  });

  test('finance positions (bursar, director, assistant_bursar, accounts_clerk) and library/counselling staff match backend RBAC', () => {
    for (const finRole of ['bursar', 'director', 'assistant_bursar', 'accounts_clerk', 'accountant']) {
      const fin = who(['school', 'teacher'], [finRole]);
      expect(canOpen('/admin/finance/fees', fin)).toBe(true);
      expect(canOpen('/admin/finance/accounting', fin)).toBe(true);
      expect(canOpen('/admin/finance/chart-of-accounts', fin)).toBe(true);
      expect(canOpen('/admin/finance/journal-entries', fin)).toBe(true);
    }
    const director = who(['school', 'teacher'], ['director']);
    expect(canOpen('/admin/settings', director)).toBe(true);

    const librarian = who(['school', 'teacher'], ['librarian']);
    expect(canOpen('/admin/library', librarian)).toBe(true);
    expect(canOpen('/admin/scan', librarian)).toBe(true);
    expect(canOpen('/admin/finance/fees', librarian)).toBe(false);

    const counselor = who(['school', 'teacher'], ['counselor']);
    expect(canOpen('/admin/scan', counselor)).toBe(true);
    expect(canOpen('/admin/finance/fees', counselor)).toBe(false);
  });
});
