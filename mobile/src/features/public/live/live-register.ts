import { router } from 'expo-router';

import { useAuth } from '@/lib/auth/auth-context';
import { useEnrolBootcamp } from '@/lib/bootcamps/queries';
import { toast } from '@/lib/toast';

import { register } from './LiveBooking';
import type { LivePage } from './types';

/**
 * Registering: sample builds go to the sample checkout; real pages send visitors to sign in, and enrol a
 * signed-in learner in the bootcamp (paid from their wallet), then open their live classes.
 */
export function useRegister(page: LivePage | null): () => void {
  const { status } = useAuth();
  const enrol = useEnrolBootcamp();
  const id = page?.bootcampId;
  if (id === undefined) return register;
  return () => {
    if (status !== 'signedIn') {
      router.push('/sign-in');
      return;
    }
    if (enrol.isPending) return;
    enrol.mutate(id, {
      onSuccess: () => {
        toast(`You're booked for ${page?.title.lead ?? ''} ${page?.title.accent ?? ''}`.trim());
        router.push('/learn/live');
      },
      onError: (e) => toast(e.message),
    });
  };
}

