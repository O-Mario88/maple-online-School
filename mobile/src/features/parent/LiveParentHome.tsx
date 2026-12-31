import { router } from 'expo-router';
import { type ReactNode, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { PageScroll } from '@/components/shell/PageScroll';
import { Button, EmptyState, ErrorText, Loading, useShell } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { ParentDesk, useCurrentChild } from '@/features/portal/PortalFrame';
import { RefScale } from '@/features/public/home/RefScale';
import { API_URL } from '@/lib/api/client';
import { parentMenu } from '@/lib/navigation';
import { toast } from '@/lib/toast';

import { useClaimParentHomeChild, useParentHome } from './home-api';
import { useParentFrame, useParentMenuCounts } from './frame-api';
import type { ParentFrame } from './frame-data';
import { useParentKind } from './parent-menu';
import { adaptParentHome, type ParentHomeLive, parentHomeNav } from './home-data';
import { PARENT_HOME_REF_WIDTH, ParentHomeDesk, ParentHomePhone } from './ParentHomeViews';

const SEARCH = 'Search classes, messages, or resources...';

/** The home with nothing to draw, in the parent's own frame: its menu and account stay. A phone's come from the shell. */
function ParentState({ wide, frame, children }: { wide: boolean; frame: ParentFrame | undefined; children: ReactNode }) {
  const state = <View style={styles.stateWrap}>{children}</View>;
  if (!wide || !frame) return state;
  return (
    <ParentDesk list={frame.list} me={frame.me} search={SEARCH} active="Dashboard">
      {state}
    </ParentDesk>
  );
}

export function LiveParentHome() {
  const { wide } = useShell();
  const { width } = useWindowDimensions();
  const query = useParentHome();
  const claim = useClaimParentHomeChild();
  const frame = useParentFrame();
  const [, setCurrentChild] = useCurrentChild();

  const counts = useParentMenuCounts();
  const kind = useParentKind(true);
  const viewData = useMemo(() => {
    if (!query.data || query.data.children_profiles.length === 0) return null;
    // The sidebar lists this parent's own menu (the school parent's or the independent parent's; the home's drawn one
    // until the API says), with the menu's counts (the chosen child's homework, the parent's unread messages).
    return { ...adaptParentHome(query.data, API_URL), nav: parentHomeNav(parentMenu(kind ?? 'independent', false), counts) };
  }, [query.data, counts, kind]);

  if (query.isPending && !viewData) {
    return (
      <View style={styles.stateWrap}>
        <Loading label="Loading family dashboard" />
      </View>
    );
  }

  if (query.data && query.data.children_profiles.length === 0) {
    // A parent with no linked child yet: the home has no child to show, so it asks them to link one.
    return (
      <ParentState wide={wide} frame={frame}>
        <EmptyState
          icon="people"
          title="No child linked yet"
          body="Link your child with the code or QR card from their school, or their Maple sign-in, to follow their learning here."
          action={<Button label="Link your child" onPress={() => router.push('/claim-child')} />}
        />
      </ParentState>
    );
  }

  if (query.isError || !viewData) {
    return (
      <ParentState wide={wide} frame={frame}>
        <ErrorText message={query.error?.message ?? 'Could not load family dashboard.'} />
        <Button label="Try again" onPress={() => void query.refetch()} />
      </ParentState>
    );
  }

  const live: ParentHomeLive = {
    onChooseChild: (id) => {
      if (frame?.list.some((c) => c.id === id)) setCurrentChild(id);
    },
    onClaimChild: (token) => {
      claim.mutate(token, {
        onSuccess: (child) => toast(`Linked ${child.fullName} (${child.school}) to your family dashboard!`),
        onError: (e) => toast(e.message),
      });
    },
  };

  if (!wide) return <ParentHomePhone p={viewData} live={live} />;
  return (
    <PageScroll style={styles.scroll}>
      <RefScale width={width} refWidth={PARENT_HOME_REF_WIDTH}>
        <ParentHomeDesk p={viewData} live={live} />
      </RefScale>
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  scroll: { backgroundColor: Maple.blueSoft },
  stateWrap: { flex: 1, backgroundColor: Maple.blueSoft, padding: 32, alignItems: 'center', justifyContent: 'center', gap: 14 },
});
