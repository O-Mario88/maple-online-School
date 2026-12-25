/** What the school's examination pages share in real builds: the school, who is signed in, and calls to the API. */
import type { ReactNode } from 'react';

import { EmptyState, Loading, Screen } from '@/components/ui';
import type { AdminMe } from '@/features/school/kit/AdminKit';
import { useMe } from '@/lib/auth/auth-context';
import { useUnreadCount } from '@/lib/inbox/queries';
import { admissionsSchools, type SchoolRef } from '@/lib/roles';
import { adminMe } from '@/lib/school/admin-me';
import { toast } from '@/lib/toast';

export const FAILED = 'That didn’t go through. Please try again.';
const NOBODY = { name: '', role: '', initial: '', notifications: 0 };

/** Runs a call to the API: nothing when it went through, or the API's own reason. */
export async function attempt(call: () => Promise<{ error?: unknown; response: Response }>): Promise<string> {
  try {
    const { error, response } = await call();
    return response.ok ? '' : ((error as { detail?: string } | undefined)?.detail ?? FAILED);
  } catch {
    return FAILED;
  }
}

export const sayWhy = (e: unknown) => toast(e instanceof Error && e.message ? e.message : FAILED);

/** The person as the school's frame shows them. */
export function useAdminPerson(school: number): AdminMe {
  const me = useMe();
  const unread = useUnreadCount();
  return me.data ? { ...adminMe(me.data, school, unread.data ?? 0), avatar: undefined } : NOBODY;
}

/** Draws a page for the school the person runs admissions at, or says who the page is for. */
export function AdmissionsSchool({ title, body, children }: { title: string; body: string; children: (school: SchoolRef) => ReactNode }) {
  const me = useMe();
  const school = me.data ? admissionsSchools(me.data.memberships)[0] : undefined;
  if (me.data && !school) {
    return (
      <Screen title={title}>
        <EmptyState icon="people" title="For school leaders and registrars" body={body} />
      </Screen>
    );
  }
  return school ? children(school) : <Loading label="Loading your schools" />;
}
