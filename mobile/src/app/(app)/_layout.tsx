import { Stack, usePathname } from 'expo-router';
import Head from 'expo-router/head';

import { AppShell } from '@/components/shell/AppShell';
import { SwitcherProvider } from '@/components/shell/ContextSwitcher';
import { PortalScreen } from '@/components/shell/PortalScreen';
import { ScreenBoundary } from '@/components/shell/ScreenBoundary';
import { FileViewerHost } from '@/features/files/FileViewerHost';
import { AccessProvider } from '@/lib/access/access-context';
import { GuardianGate } from '@/lib/auth/guardian-gate';
import { InFrontScreen } from '@/lib/media/in-front';
import { DESIGN_DATA } from '@/lib/mock';
import { navFor } from '@/lib/navigation';
import { pageTitle } from '@/lib/page-title';
import { PortalProvider, usePortal } from '@/lib/portal-context';
import { useReducedMotion } from '@/lib/motion';
import { routePath } from '@/lib/portal-frame';

// Live rooms are drawing surfaces: a stroke to the right must not be read as iOS's swipe back
// (with the fade animation that swipe works anywhere on the screen, not just from the edge).
const LIVE_ROOMS: readonly string[] = ['teach/host', 'teach/live-host/[sessionId]', 'learn/live-room'];

/** Screens only signed-in users can reach. The root layout guards this group. */
export default function SignedInLayout() {
  const still = useReducedMotion();
  return (
    <GuardianGate>
      <PortalProvider>
        <PageTitle />
        <SwitcherProvider>
          <AccessProvider>
            <AppShell>
              {/* Each screen gets its portal's frame (when the page doesn't draw it) and its own error boundary, */}
              {/* so a crash replaces only that page and the frame stays. The frame is chosen from the screen's own route. */}
              <Stack
                screenOptions={({ route }) => ({ headerShown: false, animation: still ? 'none' : 'fade', gestureEnabled: !LIVE_ROOMS.includes(route.name) })}
                screenLayout={({ route, children }) => {
                  const params = route.params as Readonly<Record<string, unknown>> | undefined;
                  const id = params?.id;
                  return (
                    <PortalScreen path={routePath(route.name, params)} courseId={typeof id === 'string' ? id : undefined}>
                      <InFrontScreen>
                        <ScreenBoundary>{children}</ScreenBoundary>
                      </InFrontScreen>
                    </PortalScreen>
                  );
                }}
              />
            </AppShell>
            <FileViewerHost />
          </AccessProvider>
        </SwitcherProvider>
      </PortalProvider>
    </GuardianGate>
  );
}

/** The page's title, named from the person's menu where it lists the page (audit D-40). */
function PageTitle() {
  const { portal } = usePortal();
  const path = usePathname();
  return (
    <Head>
      <title>{pageTitle(path, navFor(portal, DESIGN_DATA))}</title>
    </Head>
  );
}
