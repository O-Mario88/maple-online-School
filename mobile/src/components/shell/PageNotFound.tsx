/**
 * An address Maple has no page for. Someone signed in keeps their own menu, so they can carry on from it; a visitor
 * gets the public site's.
 */
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppShell } from '@/components/shell/AppShell';
import { SwitcherProvider } from '@/components/shell/ContextSwitcher';
import { PortalScreen } from '@/components/shell/PortalScreen';
import { Button, EmptyState, Screen } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { HomeNav } from '@/features/public/HomeNav';
import { LightOnly } from '@/hooks/use-theme';
import { AccessProvider } from '@/lib/access/access-context';
import { useAuth } from '@/lib/auth/auth-context';
import { PortalProvider } from '@/lib/portal-context';

const TITLE = 'Page not found';
const BODY = 'Maple has no page at this address. Check the link, or carry on from your home page.';

function Nothing({ action }: { action: string }) {
  return <EmptyState icon="search" title={TITLE} body={BODY} action={<Button label={action} variant="secondary" onPress={() => router.replace('/')} />} />;
}

export function PageNotFound() {
  const { status } = useAuth();
  if (status !== 'signedIn') {
    return (
      <LightOnly>
        <SafeAreaView style={{ flex: 1, backgroundColor: Maple.surface }}>
          <HomeNav />
          <Nothing action="Go to the home page" />
        </SafeAreaView>
      </LightOnly>
    );
  }
  return (
    <PortalProvider>
      <SwitcherProvider>
        <AccessProvider>
          <AppShell>
            <PortalScreen path="/not-found">
              <Screen title={TITLE}>
                <Nothing action="Go to my home page" />
              </Screen>
            </PortalScreen>
          </AppShell>
        </AccessProvider>
      </SwitcherProvider>
    </PortalProvider>
  );
}
