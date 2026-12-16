import { useMemo } from 'react';
import { StyleSheet } from 'react-native';

import { PageScroll } from '@/components/shell/PageScroll';
import { Button, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { useExploreActions, useExplorePage } from '@/features/learner/explore/explore-api';
import type { ExploreActions, ExplorePage } from '@/features/learner/explore/explore-data';
import { EXPLORE_REF_WIDTH, EXPLORE_TRIM, ExploreDesk, ExplorePhone } from '@/features/learner/explore/ExploreViews';
import { HomeCanvas } from '@/features/learner/home/HomeFrame';
import { useMe } from '@/lib/auth/auth-context';
import { addressName } from '@/lib/home';
import { mockData } from '@/lib/mock';

/** The page at the reference's width on desktops (scaled), or its phone layout. */
function Explore({ d, name, act }: { d: ExplorePage; name: string; act?: ExploreActions }) {
  const { wide } = useShell();
  if (!wide) return <ExplorePhone d={d} name={name} act={act} />;
  return (
    <PageScroll style={styles.deskBg}>
      <HomeCanvas refWidth={EXPLORE_REF_WIDTH} trim={EXPLORE_TRIM}>
        <ExploreDesk d={d} name={name} act={act} />
      </HomeCanvas>
    </PageScroll>
  );
}

/** A real build: the catalogue, the learner's set-up, marks and live classes from the API. */
function LiveExplorePage() {
  const state = useExplorePage();
  const act = useExploreActions();
  const me = useMe();
  const name = me.data ? addressName(me.data.full_name) : '';
  if (state.status === 'loading') return <Loading label="Loading Explore" />;
  if (state.status === 'failed') {
    return (
      <Screen title="Explore & Learn">
        <ErrorText message="Could not load the catalogue." />
        <Button label="Try again" variant="secondary" onPress={state.retry} />
      </Screen>
    );
  }
  return <Explore d={state.page} name={name} act={act} />;
}

/** The learner's Explore & Learn page: subjects, past papers, live classes and the day's plan. */
export default function ExploreScreen() {
  const mock = useMemo(() => mockData(), []);
  if (!mock) return <LiveExplorePage />;
  return <Explore d={mock.learner.explore} name={mock.learner.learnerHome.name.split(' ')[0]} />;
}

const styles = StyleSheet.create({ deskBg: { backgroundColor: Maple.blueSoft } });
