import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { Button, EmptyState, Loading, Screen, useShell } from '@/components/ui';
import { useSetupWizard } from '@/features/auth/onboarding/setup-api';
import { accountFromApi } from '@/features/learner/account/account';
import { useLearnerAccount } from '@/features/learner/account/account-api';
import { useCareerCompass, useSaveCompass } from '@/features/learner/careers/compass-api';
import { compassFromApi } from '@/features/learner/careers/compass-data';
import { useCounselling, useCounsellingActions } from '@/features/learner/careers/counselling-api';
import { counsellingFromApi, localAt } from '@/features/learner/careers/counselling-data';
import { CompassDesk, CompassPhone } from '@/features/learner/careers/CompassViews';
import { type CompassKeeper, sampleFromToday } from '@/features/learner/careers/useCompass';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { mockData } from '@/lib/mock';

const TITLE = 'Career Compass';

/**
 * A real build: the careers, scholarships and events Maple writes, the learner's own answers,
 * saves, steps and sign-ups, each change saved, and counselling with the counsellors Maple has
 * checked. Universities and programs, applications and communities stay hidden until Maple has them.
 */
function LiveCompass({ tab, wide }: { tab?: string; wide: boolean }) {
  const compass = useCareerCompass();
  const account = useLearnerAccount();
  const setup = useSetupWizard(true);
  const me = useMe();
  const save = useSaveCompass();
  const counselling = useCounselling();
  const actions = useCounsellingActions();
  const owner = me.data ? String(me.data.id) : null;
  const keeper = useMemo<CompassKeeper | undefined>(() => (owner ? { owner, save, counselling: actions } : undefined), [owner, save, actions]);

  const ready = compass.data && account.data && counselling.data && setup.status === 'ready' && keeper;
  if (ready) {
    const wizard = setup.wizard.countries.length > 0 ? setup.wizard : null;
    const a = accountFromApi(account.data, wizard, setup.saved);
    const directory = compassFromApi(compass.data, API_URL, { name: a.name, className: a.grade, subjects: a.chosen });
    const cc = { ...directory, counseling: counsellingFromApi(counselling.data, API_URL, localAt(new Date().toISOString())) };
    const props = { cc, tab, keeper };
    return wide ? <CompassDesk {...props} /> : <CompassPhone {...props} />;
  }

  const failed = compass.isError || account.isError || me.isError || counselling.isError || setup.status === 'failed';
  const retry = () => {
    void compass.refetch();
    void counselling.refetch();
    void account.refetch();
    void me.refetch();
    if (setup.status === 'failed') setup.retry();
  };
  return (
    <Screen title={TITLE}>
      {failed ? (
        <EmptyState icon="alert" title="Career Compass didn’t load" body="Check your connection and try again." action={<Button label="Try again" variant="secondary" onPress={retry} />} />
      ) : (
        <Loading label="Loading your Career Compass" />
      )}
    </Screen>
  );
}

/** Career Compass: interests, careers, counselling, scholarships and career events (the sample build also shows programs, applications and communities). */
export default function CareerCompassScreen() {
  const mock = useMemo(() => mockData(), []);
  const cc = useMemo(() => (mock ? sampleFromToday(mock.learner.careerCompass) : null), [mock]);
  const { wide } = useShell();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const at = typeof tab === 'string' ? tab : undefined;
  if (!mock || !cc) return <LiveCompass tab={at} wide={wide} />;
  const props = { cc, avatar: mock.learner.learnerHome.avatar, tab: at };
  return wide ? <CompassDesk {...props} /> : <CompassPhone {...props} />;
}
