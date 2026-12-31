import type { Person } from '@/lib/navigation';

import { canOpen } from './roles';
import { whoIs } from './who';

/** An institution account with one place at a school, as the audit's invited staff have (F-010). */
const staff = (role: string, seesFinances = false, status = 'active'): Person => ({
  role: 'institution',
  children: [],
  memberships: [{ role, status, sees_finances: seesFinances }],
});
const opens = (person: Person, path: string) => canOpen(path, whoIs(person));

describe('what an institution account may open', () => {
  it.each(['registrar', 'dos', 'exam_officer', 'deputy', 'ict_admin', 'librarian'])('keeps Finance and Accounting from a %s without finance rights', (role) => {
    expect(opens(staff(role), '/admin/finance/fees')).toBe(false);
    expect(opens(staff(role), '/admin/finance/accounting')).toBe(false);
  });

  it('opens Finance and Accounting to whoever the API says sees the money', () => {
    expect(opens(staff('headteacher', true), '/admin/finance/fees')).toBe(true);
    expect(opens(staff('registrar', true), '/admin/finance/journal-entries')).toBe(true);
    expect(opens(staff('registrar', true, 'suspended'), '/admin/finance/fees')).toBe(false);
  });

  it('follows the school role for the rest of the school pages', () => {
    expect(opens(staff('dos'), '/admin/subscription')).toBe(false);
    expect(opens(staff('dos'), '/admin/settings')).toBe(true);
    expect(opens(staff('registrar'), '/admin/settings')).toBe(false);
    expect(opens(staff('registrar'), '/admin/admissions')).toBe(true);
    expect(opens(staff('librarian'), '/admin/admissions')).toBe(false);
    expect(opens(staff('librarian'), '/admin/rosters')).toBe(true);
  });

  it('opens Counselling to a teacher who counsels at a school, by role or because the school named them (audit A68)', () => {
    const teacher = (role: string, counsels: boolean, status = 'active'): Person => ({ role: 'teacher', children: [], memberships: [{ role, status, counsels }] });
    expect(opens(teacher('counselor', true), '/admin/counselling')).toBe(true);
    expect(opens(teacher('subject_teacher', true), '/admin/counselling')).toBe(true);
    expect(opens(teacher('subject_teacher', false), '/admin/counselling')).toBe(false);
    expect(opens(teacher('subject_teacher', true, 'suspended'), '/admin/counselling')).toBe(false);
    expect(opens(teacher('subject_teacher', true), '/admin/rosters')).toBe(false);
    expect(opens(staff('headteacher'), '/admin/counselling')).toBe(true);
  });

  it('opens the set-up pages to an account that has no school yet', () => {
    const newcomer: Person = { role: 'institution', children: [], memberships: [] };
    expect(opens(newcomer, '/admin/onboarding')).toBe(true);
    expect(opens(newcomer, '/admin/settings')).toBe(true);
    expect(opens(newcomer, '/admin/finance/fees')).toBe(false);
  });
});
