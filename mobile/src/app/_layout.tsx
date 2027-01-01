import { QueryClientProvider } from '@tanstack/react-query';
import { DefaultTheme, type Href, router, Stack, ThemeProvider, usePathname, useUnstableGlobalHref } from 'expo-router';
import Head from 'expo-router/head';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { KeyboardRoom } from '@/components/shell/KeyboardRoom';
import { NotReached } from '@/components/shell/ScreenBoundary';
import { SignedInSite } from '@/components/shell/SignedInSite';
import { SkipLink } from '@/components/shell/SkipLink';
import { ToastHost } from '@/components/ui/ToastHost';
import { mapleNavTheme } from '@/lib/appearance';
import { useReportActivity } from '@/lib/activity';
import { mapleQueryClient, readAgainOnReturn } from '@/lib/api/query-client';
import { linkOpened, pageOnScreen, takeAfterSignIn } from '@/lib/auth/after-sign-in';
import { useLinksWhileSignedOut } from '@/lib/auth/links-while-signed-out';
import { AuthProvider, useAuth } from '@/lib/auth/auth-context';
import { INTER_FAMILY } from '@/lib/fonts/inter';
import { InFrontScreen } from '@/lib/media/in-front';
import { useReportPresence } from '@/lib/presence';
import { pageTitle } from '@/lib/page-title';
import { drawsWhileRestoring, goesHomeOnSignIn, opensSignIn, saysNotReached, sessionOf, signedOutLanding } from '@/lib/landing';
import { DESIGN_DATA, DESIGN_FROM_DATABASE, mockData } from '@/lib/mock';
import { Maple } from '@/constants/maple';

// Signed-out visitors who open a signed-in address (such as /) land on the public
// homepage on the web once it has its content, and on sign-in otherwise and in the
// phone apps, not on whichever public page happens to be first.
export const unstable_settings = { anchor: signedOutLanding(Platform.OS, DESIGN_DATA) };

/** Last resort for a crash outside a screen; screens have their own boundary in app/(app)/_layout.tsx. */
export { RootErrorBoundary as ErrorBoundary } from '@/components/shell/ScreenBoundary';

SplashScreen.preventAutoHideAsync();

// The space the navigator shows while a page opens is Maple's page colour (see lib/appearance).
const NAV_THEME = mapleNavTheme(DefaultTheme);

export default function RootLayout() {
  const [queryClient] = useState(mapleQueryClient);
  useEffect(() => (Platform.OS === 'web' ? undefined : readAgainOnReturn()), []);
  // Inter is every page's font. On iOS and Android it loads from the app in moments, so the splash
  // screen waits for it. On the web the page draws at once in the system font and swaps to Inter
  // when it arrives: waiting meant a blank page while 1.7 MB of font downloaded (18 s on a slow phone).
  const [fontsLoaded, fontError] = useFonts(INTER_FAMILY);
  if (!fontsLoaded && !fontError && Platform.OS !== 'web') return null;

  const app = (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ThemeProvider value={NAV_THEME}>
          {/* Dark status bar icons on Maple's light pages; screens with a dark header (live rooms) set their own while open. */}
          <StatusBar style="dark" />
          {/* The web manifest makes Maple installable as an app on a computer (where it gets the sidebar). */}
          <Head>
            <link rel="manifest" href="/manifest.json" />
            <meta name="theme-color" content={Maple.blue} />
          </Head>
          <KeyboardRoom>
            <RootNavigator />
            <ToastHost />
          </KeyboardRoom>
        </ThemeProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
  // On the local design database every sample page draws from the database: wait until it has loaded.
  // Loaded only by the build that draws its sample pages from the design database, so visitors never download it.
  if (process.env.EXPO_PUBLIC_DESIGN_SOURCE === 'database' && DESIGN_FROM_DATABASE) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { DesignPagesGate } = require('@/components/shell/DesignPagesGate') as typeof import('@/components/shell/DesignPagesGate');
    return <DesignPagesGate>{app}</DesignPagesGate>;
  }
  return app;
}

function RootNavigator() {
  const { status, unreached, guest, demo } = useAuth();
  // A teacher's page says Online now only while they have Maple open (lib/presence.ts); design builds report nothing.
  useReportPresence(mockData() == null);
  const current = sessionOf(status, demo);
  const path = usePathname();
  const href = useUnstableGlobalHref();
  useReportActivity(path, mockData() == null);
  const previous = useRef(current);
  // Set when someone has just signed in: signing in closes the sign-in page and the app falls back to
  // its anchor (on the web, the homepage), so the dashboard opens once that fall-back has happened.
  const goHome = useRef(false);

  // A signed-in page's address is kept so that signing in goes to it, when the visitor opens it signed out (the
  // router moves them off it before anything else can read it) and when their sign-in runs out on it.
  const signedInPage = !drawsWhileRestoring(path);
  useEffect(() => {
    if (signedInPage && status !== 'signedOut') pageOnScreen(href);
  }, [href, signedInPage, status]);
  const opened = useRef(status === 'restoring' && signedInPage && path !== '/' ? href : null);
  useEffect(() => {
    if (status === 'restoring') return;
    if (opened.current && status === 'signedOut' && !guest) linkOpened(opened.current);
    opened.current = null;
  }, [status, guest]);
  useLinksWhileSignedOut(status === 'signedOut' && !guest);

  useEffect(() => {
    if (status !== 'restoring' || unreached) {
      SplashScreen.hideAsync();
    }
    if (goesHomeOnSignIn(previous.current, current)) goHome.current = true;
    previous.current = current;
  }, [status, unreached, current]);

  useEffect(() => {
    if (!goHome.current || status !== 'signedIn' || path === '/sign-in' || path === '/sign-up') return;
    goHome.current = false;
    // Someone who had to sign in to open a link goes back to it, still open underneath; anyone else to their dashboard.
    const link = takeAfterSignIn();
    if (link) {
      if (path !== link) router.dismissTo(link as Href);
    } else if (path !== '/') router.replace('/');
  }, [path, status]);

  // The splash screen stays up while the saved session is checked. Pages anyone can open draw at once,
  // so the web server sends them with their content; signed-in pages wait for the session.
  if (unreached && saysNotReached(path)) return <NotReached onRetry={unreached.tryAgain} />;
  if (status === 'restoring' && !drawsWhileRestoring(path)) return null;

  const signedIn = status === 'signedIn';
  return (
    <>
      {/* Each page's own title (audit D-40); signed-in pages name it from the person's menu in (app)/_layout. */}
      <Head>
        <title>{pageTitle(path, null)}</title>
      </Head>
      <SkipLink />
      <Stack
        screenOptions={{ headerShown: false }}
        screenLayout={({ children, route }) => (
          <InFrontScreen>
            <SignedInSite page={route.name}>{children}</SignedInSite>
          </InFrontScreen>
        )}>
        {/* Visitors browsing free get the app's pages too; each one shows them only what is free. */}
        <Stack.Protected guard={signedIn || guest}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn}>
          {/* The live classroom takes the whole screen, outside the app shell. */}
          <Stack.Screen name="classroom/[slug]" />
          {/* A counseling call takes the whole screen too. */}
          <Stack.Screen name="counseling/[session]" />
        </Stack.Protected>
        {/* Open to visitors, including the design sample's demo learner, so Sign in and Get started reach them. */}
        <Stack.Protected guard={opensSignIn(current)}>
          <Stack.Screen name="sign-in" />
          <Stack.Screen name="sign-up" />
          <Stack.Screen name="forgot-password" />
        </Stack.Protected>
        {/* Opened from emailed links, whether or not someone is signed in. */}
        <Stack.Screen name="activate" />
        <Stack.Screen name="reset-password" />
        {/* Public pages (PUBLIC_PREVIEWS in lib/public-previews): open to everyone. */}
        <Stack.Screen name="welcome" />
        <Stack.Screen name="courses/[slug]" />
        <Stack.Screen name="universities/index" />
        <Stack.Screen name="universities/[slug]" />
        <Stack.Screen name="explore" />
        <Stack.Screen name="schools" />
        <Stack.Screen name="p/digest/[token]" />
        <Stack.Screen name="passport/[token]" />
        <Stack.Screen name="pay/[token]" />
        <Stack.Screen name="shorts" />
        <Stack.Screen name="live/[slug]" />
        <Stack.Screen name="past-papers/[board]/[subject]/[year]" />
        {/* Teacher storefronts at /@handle; other unknown addresses show "Page not found" there. */}
        <Stack.Screen name="[handle]" />
        <Stack.Screen name="event" />
        <Stack.Screen name="digest" />
        <Stack.Screen name="pay" />
        <Stack.Screen name="verify" />
        <Stack.Screen name="help" />
        <Stack.Screen name="get-started" />
        <Stack.Screen name="qr-sign-in" />
        <Stack.Screen name="qr-login" />
        <Stack.Screen name="consent" />
        <Stack.Screen name="guardian-consent" />
        <Stack.Screen name="claim-child" />
        <Stack.Screen name="join/index" />
        <Stack.Screen name="join/[code]" />
        <Stack.Screen name="pricing" />
        <Stack.Screen name="curriculums" />
        <Stack.Screen name="teachers" />
        <Stack.Screen name="teachers/apply" />
        <Stack.Screen name="about" />
        <Stack.Screen name="terms" />
        <Stack.Screen name="privacy" />
      </Stack>
    </>
  );
}
