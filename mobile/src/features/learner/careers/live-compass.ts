/**
 * A real build's Career Compass for the pages that draw it (Career Compass and My Plan's Career Path): what Maple
 * writes, the learner's class and subjects, what they keep, and how each change is saved.
 */
import { useEffect, useMemo } from 'react';

import { useSetupWizard } from '@/features/auth/onboarding/setup-api';
import { accountFromApi } from '@/features/learner/account/account';
import { useLearnerAccount } from '@/features/learner/account/account-api';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';

import { useCareerCompass, useSaveCompass } from './compass-api';
import { compassFromApi } from './compass-data';
import { compassServed } from './compass-sync';
import type { CC, CompassKeeper } from './useCompass';

export type LiveCompass =
  | { state: 'ready'; cc: CC; keeper: CompassKeeper }
  | { state: 'loading' }
  | { state: 'failed'; retry: () => void };

export function useLiveCompass(): LiveCompass {
  const compass = useCareerCompass();
  const account = useLearnerAccount();
  const setup = useSetupWizard(true);
  const me = useMe();
  const owner = me.data ? String(me.data.id) : null;
  const save = useSaveCompass(owner);
  const keeper = useMemo<CompassKeeper | undefined>(() => (owner ? { owner, save } : undefined), [owner, save]);

  const ready = Boolean(compass.data && account.data && setup.status === 'ready' && keeper);
  const mine = compass.data?.mine;
  // After the page has put the learner's saves up, what the server has follows.
  useEffect(() => {
    if (ready && owner && mine) compassServed(owner, mine);
  }, [ready, owner, mine]);

  if (compass.data && account.data && setup.status === 'ready' && keeper) {
    const a = accountFromApi(account.data, setup.wizard.countries.length > 0 ? setup.wizard : null, setup.saved);
    return { state: 'ready', keeper, cc: compassFromApi(compass.data, API_URL, { name: a.name, className: a.grade, subjects: a.chosen }) };
  }
  if (compass.isError || account.isError || me.isError || setup.status === 'failed') {
    return {
      state: 'failed',
      retry: () => {
        void compass.refetch();
        void account.refetch();
        void me.refetch();
        if (setup.status === 'failed') setup.retry();
      },
    };
  }
  return { state: 'loading' };
}
