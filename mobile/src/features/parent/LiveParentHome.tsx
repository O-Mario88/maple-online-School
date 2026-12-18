import { useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { PageScroll } from '@/components/shell/PageScroll';
import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { RefScale } from '@/features/public/home/RefScale';
import { API_URL } from '@/lib/api/client';
import { parentHomeMenu } from '@/lib/navigation';
import { toast } from '@/lib/toast';

import { useClaimParentHomeChild, useParentHome } from './home-api';
import { useParentMenuCounts } from './frame-api';
import { adaptParentHome, type ParentHomeLive, parentHomeNav } from './home-data';
import { PARENT_HOME_REF_WIDTH, ParentHomeDesk, ParentHomePhone } from './ParentHomeViews';

export function LiveParentHome() {
  const { wide } = useShell();
  const { width } = useWindowDimensions();
  const query = useParentHome();
  const claim = useClaimParentHomeChild();

  const counts = useParentMenuCounts();
  const viewData = useMemo(() => {
    if (!query.data || query.data.children_profiles.length === 0) return null;
    // The sidebar's counts come from the parent menu (the chosen child's homework, the parent's unread messages).
    return { ...adaptParentHome(query.data, API_URL), nav: parentHomeNav(parentHomeMenu(false), counts) };
  }, [query.data, counts]);

  if (query.isPending && !viewData) {
    return (
      <View style={styles.stateWrap}>
        <Loading label="Loading family dashboard" />
      </View>
    );
  }

  if (query.isError || !viewData) {
    return (
      <View style={styles.stateWrap}>
        <ErrorText message={query.error?.message ?? 'Could not load family dashboard.'} />
        <Button label="Try again" onPress={() => void query.refetch()} />
      </View>
    );
  }

  const live: ParentHomeLive = {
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
