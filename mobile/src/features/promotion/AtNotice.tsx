import { router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { type LayoutChangeEvent, View } from 'react-native';

import { useBringIntoView } from '@/components/shell/bring-into-view';

/** What the server's promotion notices add to the page's address (`promotion/told.go`). */
const SHOW = 'promotion';
/** How long the page follows the card down while the cards above it are still loading. */
const FOLLOW_MS = 2500;

/** Round the promotion card, which sits down a long page: its notice opens the page at the card. */
export function AtNotice({ children }: { children: ReactNode }) {
  const { show } = useLocalSearchParams<{ show?: string }>();
  const asked = show === SHOW;
  const [drawn, setDrawn] = useState(false);
  const [place, bring] = useBringIntoView();
  const following = asked && drawn;
  useEffect(() => {
    if (following) bring();
  });
  useEffect(() => {
    if (!following) return;
    const stop = setTimeout(() => router.setParams({ show: undefined }), FOLLOW_MS);
    return () => clearTimeout(stop);
  }, [following]);
  const laidOut = (e: LayoutChangeEvent) => {
    setDrawn(e.nativeEvent.layout.height > 0);
    if (following) bring();
  };
  return (
    <View ref={place} collapsable={false} onLayout={laidOut} testID="at-notice">
      {children}
    </View>
  );
}
