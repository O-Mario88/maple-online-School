import { usePathname } from 'expo-router';
import Head from 'expo-router/head';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SwitcherProvider } from '@/components/shell/ContextSwitcher';
import { SignedInPhoneTop } from '@/components/shell/PhoneTop';
import { LearnerChrome } from '@/components/shell/LearnerChrome';
import { PortalTabs } from '@/components/shell/PortalTabs';
import { Button, EmptyState, Loading } from '@/components/ui';
import type { CC } from '@/features/learner/careers/useCompass';
import { L, LightFrame } from '@/features/learner/frame/LightFrame';
import { RefScale } from '@/features/public/home/RefScale';
import { HomeNav } from '@/features/public/HomeNav';
import { LightOnly } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth/auth-context';
import { usePhoneApp } from '@/lib/phone-app';
import { PortalProvider } from '@/lib/portal-context';

import { useUniversities } from './universities-api';

/** From this width the page is laid out at the reference width and scaled to fit. */
const DESKTOP_MIN = 1200;
const REF_WIDTH = 1536;
const DIRECTORY_TITLE = 'Universities & Programs Directory | Maple';

/**
 * The directory's frame: signed-in learners get the light learner frame (the reference); visitors get
 * the public top bar. The directory is free either way.
 */
export function DirectoryFrame({ title, description, children }: { title: string; description: string; children: (phone: boolean) => ReactNode }) {
  const { width } = useWindowDimensions();
  const { status } = useAuth();
  const path = usePathname();
  const phoneApp = usePhoneApp();
  const phone = width < DESKTOP_MIN;
  const head = (
    <Head>
      <title>{title}</title>
      <meta name="description" content={description} />
    </Head>
  );
  if (status === 'signedIn') {
    // The directory is outside the signed-in app, so its bars are told here which portal the person is using.
    return (
      <PortalProvider>
        {phone ? (
          // The top bar's profile button opens the account menu, which the signed-in app provides on its own pages.
          <SwitcherProvider>
            <View style={s.phoneRoot}>
              {head}
              <SignedInPhoneTop />
              <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={s.phone}>{children(true)}</ScrollView>
              {/* The phone apps' top bar has no menu button, so the page carries the bottom bar like every other. */}
              {phoneApp ? <PortalTabs path={path} /> : null}
            </View>
          </SwitcherProvider>
        ) : (
          <LearnerChrome>
            <LightFrame>
              {head}
              {children(false)}
            </LightFrame>
          </LearnerChrome>
        )}
      </PortalProvider>
    );
  }
  return (
    <LightOnly>
      {head}
      <SafeAreaView style={s.safe} edges={['top', 'left', 'right']}>
        <HomeNav />
        <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={phone ? s.phone : undefined}>
          {phone ? (
            children(true)
          ) : (
            <RefScale width={width} refWidth={REF_WIDTH}>
              <View style={s.desk}>{children(false)}</View>
            </RefScale>
          )}
        </ScrollView>
      </SafeAreaView>
    </LightOnly>
  );
}

/**
 * A real build's directory page: the institutions and programs Maple published, drawn by children; while
 * they load, before any are published, or when they don't load, the frame says so.
 */
export function LiveDirectory({ title, description, children }: { title: string | ((cc: CC) => string); description: string; children: (cc: CC, phone: boolean) => ReactNode }) {
  const live = useUniversities();
  // A profile names its institution once the directory is in; until then the page is the directory's.
  const named = typeof title === 'string' ? title : live.status === 'ready' ? title(live.cc) : DIRECTORY_TITLE;
  return (
    <DirectoryFrame title={named} description={description}>
      {(phone) => {
        if (live.status === 'ready') return children(live.cc, phone);
        if (live.status === 'loading') return <Loading label="Loading the directory" />;
        if (live.status === 'unpublished')
          return <EmptyState icon="cap" title="The directory isn’t published yet" body="Maple will list verified universities, colleges and their programs here once they are checked." />;
        return <EmptyState icon="alert" title="The directory didn’t load" body="Check your connection and try again." action={<Button label="Try again" variant="secondary" onPress={live.retry} />} />;
      }}
    </DirectoryFrame>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: L.canvas },
  phoneRoot: { flex: 1, backgroundColor: L.canvas },
  phone: { gap: 16, padding: 16, paddingBottom: 110 },
  desk: { width: REF_WIDTH, paddingHorizontal: 40, paddingVertical: 28, backgroundColor: L.canvas },
});
