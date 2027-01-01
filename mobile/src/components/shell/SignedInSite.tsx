import { usePathname } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Maple } from '@/constants/maple';
import { useAuth } from '@/lib/auth/auth-context';
import { usePhoneApp } from '@/lib/phone-app';
import { PortalProvider } from '@/lib/portal-context';
import { InSignedInSite, SITE_PAGES } from '@/lib/signed-in-site';
import { useWindowDimensions } from '@/lib/window-size';

import { SwitcherProvider } from './ContextSwitcher';
import { SignedInPhoneTop } from './PhoneTop';
import { PortalTabs } from './PortalTabs';

/** In the phone apps, a page of the website opened by someone signed in, between the app's own two bars. */
export function SignedInSite({ page, children }: { page: string; children: ReactNode }) {
  const phoneApp = usePhoneApp();
  const { status } = useAuth();
  const path = usePathname();
  const { width, height } = useWindowDimensions();
  if (!phoneApp || status !== 'signedIn' || !SITE_PAGES.has(page)) return children;
  return (
    <PortalProvider>
      <SwitcherProvider>
        <View style={styles.root}>
          <SignedInPhoneTop />
          {/* The bars own the notch and the home indicator, so the page between them measures no insets of its own. */}
          <SafeAreaProvider style={styles.page} initialMetrics={{ frame: { x: 0, y: 0, width, height }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
            <InSignedInSite value>{children}</InSignedInSite>
          </SafeAreaProvider>
          <PortalTabs path={path} />
        </View>
      </SwitcherProvider>
    </PortalProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Maple.canvas },
  page: { flex: 1 },
});
