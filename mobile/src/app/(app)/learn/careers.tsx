import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { Button, EmptyState, Loading, Screen, useShell } from '@/components/ui';
import { useCounselling, useCounsellingActions } from '@/features/learner/careers/counselling-api';
import { counsellingFromApi, localAt } from '@/features/learner/careers/counselling-data';
import { useLiveCompass } from '@/features/learner/careers/live-compass';
import { CompassDesk, CompassPhone } from '@/features/learner/careers/CompassViews';
import { PlanPages } from '@/features/learner/frame/SectionTabs';
import { type CompassKeeper, sampleFromToday } from '@/features/learner/careers/useCompass';
import { API_URL } from '@/lib/api/client';
import { mockData } from '@/lib/mock';

const TITLE = 'Career Compass';

/**
 * A real build: the careers, scholarships and events Maple writes, the learner's own answers,
 * saves, steps and sign-ups, each change saved, and counselling with the counsellors Maple has
 * checked. Universities and programs, applications and communities stay hidden until Maple has them.
 */
function LiveCompass({ tab, subject, wide }: { tab?: string; subject?: string; wide: boolean }) {
  const compass = useLiveCompass();
  const counselling = useCounselling();
  const actions = useCounsellingActions();
  const kept = compass.state === 'ready' ? compass.keeper : null;
  const keeper = useMemo<CompassKeeper | undefined>(() => (kept ? { ...kept, counselling: actions } : undefined), [kept, actions]);

  if (compass.state === 'ready' && counselling.data) {
    const cc = { ...compass.cc, counseling: counsellingFromApi(counselling.data, API_URL, localAt(new Date().toISOString())) };
    const props = { cc, tab, keeper, subject };
    return wide ? <CompassDesk {...props} /> : <CompassPhone {...props} />;
  }

  const failed = compass.state === 'failed' || counselling.isError;
  const retry = () => {
    if (compass.state === 'failed') compass.retry();
    void counselling.refetch();
  };
  return (
    <Screen width="wide" above={<PlanPages open="careers" />} title={TITLE}>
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
  const { tab, subject } = useLocalSearchParams<{ tab?: string; subject?: string }>();
  const at = typeof tab === 'string' ? tab : undefined;
  const about = typeof subject === 'string' && subject ? subject : undefined;
  if (!mock || !cc) return <LiveCompass tab={at} subject={about} wide={wide} />;
  const props = { cc, avatar: mock.learner.learnerHome.avatar, tab: at, subject: about };
  return wide ? <CompassDesk {...props} /> : <CompassPhone {...props} />;
}
