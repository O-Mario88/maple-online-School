import { useCallback, useMemo } from 'react';

import { useMe, useOptionalMe } from '@/lib/auth/auth-context';
import { isLearnerAccount } from '@/lib/navigation';

import { canOpen, type Who } from './roles';
import { whoIs } from './who';

/** The signed-in account's portals and school roles, for role checks. */
export function useWho(): Who {
  const me = useMe();
  return useMemo<Who>(() => {
    const person = me.data;
    return person ? whoIs(person) : { portals: ['learner'], schoolRoles: [], institution: false, seesFinances: false };
  }, [me.data]);
}

/** Whether the account's role may open a page; menus drop what it can't. */
export function useCanOpen(): (path: string) => boolean {
  const who = useWho();
  return useCallback((path: string) => canOpen(path.split('?')[0], who), [who]);
}

const useSafeOptionalMe = typeof useOptionalMe === 'function' ? useOptionalMe : () => null;

/** Role checker for shared frames that may also render in isolated tests without AuthProvider. */
export function useOptionalCanOpen(): ((path: string) => boolean) | null {
  const person = useSafeOptionalMe();
  return useMemo(() => {
    if (!person) return null;
    const who = whoIs(person);
    return (path: string) => canOpen(path.split('?')[0], who);
  }, [person]);
}

/** Whether the signed-in account is a learner's (false signed out, or in a frame drawn without AuthProvider). */
export function useIsLearnerAccount(): boolean {
  return isLearnerAccount(useSafeOptionalMe() ?? null);
}
