import { type Person, portalsFor } from '@/lib/navigation';

import { isSchoolStaff, type Who } from './roles';

/** The portals, school roles and finance rights a signed-in person's account carries. */
export function whoIs(person: Person): Who {
  const active = person.memberships.filter((m) => m.status === 'active');
  const schoolRoles = active.map((m) => m.role);
  return {
    portals: portalsFor(person),
    schoolRoles,
    // Someone with a place at a school follows that place, whatever kind of account they signed up with.
    institution: person.role === 'institution' && !schoolRoles.some(isSchoolStaff),
    seesFinances: active.some((m) => m.sees_finances === true),
    counsels: active.some((m) => m.counsels === true),
  };
}
