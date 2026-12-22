import { router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useMemo, useSyncExternalStore } from 'react';
import { StyleSheet } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, EmptyState, Loading } from '@/components/ui';
import { RefScale } from '@/features/public/home/RefScale';
import { HomeNav } from '@/features/public/HomeNav';
import { useLiveClass } from '@/features/public/live/live-api';
import { register } from '@/features/public/live/LiveBooking';
import { LIVE_REF_WIDTH, LiveDesk } from '@/features/public/live/LiveDesk';
import { LivePhone } from '@/features/public/live/LivePhone';
import type { LivePage } from '@/features/public/live/types';
import { Brand } from '@/features/public/palette';
import { LightOnly } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth/auth-context';
import { useEnrolBootcamp, useSaveBootcamp, useSavedBootcamps } from '@/lib/bootcamps/queries';
import { LiveSaveContext, type LiveSave } from '@/features/public/live/live-save';
import { mockData } from '@/lib/mock';
import { toast } from '@/lib/toast';
import { Maple } from '@/constants/maple';
import { PageScroll } from '@/components/shell/PageScroll';

/** From this width the page is the reference itself, scaled to fit. */
const DESKTOP_MIN = 1200;
// For useSyncExternalStore: false while the static page renders and hydrates, true once the browser draws.
const NEVER_CHANGES = () => () => undefined;
const IN_BROWSER = () => true;
const ON_SERVER = () => false;

function Message({ wide, title, body, action }: { wide: boolean; title: string; body: string; action?: ReactNode }) {
  return (
    <LightOnly>
      <SafeAreaView style={styles.safe}>
        <HomeNav active="Live Classes" />
        <EmptyState icon="search" title={title} body={body} action={action} />
      </SafeAreaView>
    </LightOnly>
  );
}

/**
 * Registering: sample builds go to the sample checkout; real pages send visitors to sign in, and enrol a
 * signed-in learner in the bootcamp (paid from their wallet), then open their live classes.
 */
function useRegister(page: LivePage | null): () => void {
  const { status } = useAuth();
  const enrol = useEnrolBootcamp();
  const id = page?.bootcampId;
  if (id === undefined) return register;
  return () => {
    if (status !== 'signedIn') {
      router.push('/sign-in');
      return;
    }
    if (enrol.isPending) return;
    enrol.mutate(id, {
      onSuccess: () => {
        toast(`You're booked for ${page?.title.lead ?? ''} ${page?.title.accent ?? ''}`.trim());
        router.push('/learn/live');
      },
      onError: (e) => toast(e.message),
    });
  };
}

/**
 * The heart on a real page: a signed-in person's saved list from the API; a visitor is sent to sign in.
 * Sample builds keep the heart for the visit.
 */
function useSave(page: LivePage | null): LiveSave | null {
  const { status } = useAuth();
  const signedIn = status === 'signedIn';
  const id = page?.bootcampId;
  const saved = useSavedBootcamps(signedIn && id !== undefined);
  const save = useSaveBootcamp();
  if (id === undefined) return null;
  const isSaved = saved.data?.includes(id) ?? false;
  return {
    saved: save.isPending ? save.variables.save : isSaved,
    toggle: () => {
      if (!signedIn) {
        router.push('/sign-in');
        return;
      }
      if (save.isPending) return;
      save.mutate({ id, save: !isSaved }, { onSuccess: () => toast(isSaved ? 'Removed from your saved live classes' : 'Saved to your live classes'), onError: (e) => toast(e.message) });
    },
  };
}

/**
 * Inventory 9: a public live class or bootcamp page anyone can open from a shared link. Sample builds draw
 * the design's sample class; real builds draw the bootcamp from the API (useLiveClass).
 */
export default function LiveSessionScreen() {
  const { slug } = useLocalSearchParams<{ slug?: string }>();
  const mock = useMemo(() => mockData(), []);
  const { width } = useWindowDimensions();
  const desktop = width >= DESKTOP_MIN;
  const live = useLiveClass(slug, !mock);
  // The static page is rendered without the slug; draw the loading page until the browser takes over.
  const mounted = useSyncExternalStore(NEVER_CHANGES, IN_BROWSER, ON_SERVER);
  const page: LivePage | null = mock ? mock.publicPages.liveSession : live.status === 'ready' ? live.page : null;
  const onRegister = useRegister(page);
  const save = useSave(page);

  if (!mounted || (!mock && live.status === 'loading')) {
    return (
      <LightOnly>
        <SafeAreaView style={styles.safe}>
          <HomeNav active="Live Classes" />
          <Loading label="Loading this live class" />
        </SafeAreaView>
      </LightOnly>
    );
  }
  if (!mock && live.status === 'failed') {
    return <Message wide={desktop} title="We couldn't load this live class" body="Check your connection and try again." action={<Button label="Try again" variant="secondary" compact onPress={live.retry} />} />;
  }
  if (!page || slug !== page.slug) {
    return (
      <Message
        wide={desktop}
        title="Live class not found"
        body="It may have finished or the link may be old."
        action={<Button label="See live classes" variant="secondary" compact onPress={() => router.push('/explore')} />}
      />
    );
  }

  if (!desktop) {
    return (
      <LightOnly>
        <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
          <LiveSaveContext.Provider value={save}>
            <LivePhone s={page} onRegister={onRegister} />
          </LiveSaveContext.Provider>
        </SafeAreaView>
      </LightOnly>
    );
  }

  return (
    <LightOnly>
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
        <HomeNav active="Live Classes" />
        <PageScroll style={styles.page}>
          <RefScale width={width} refWidth={LIVE_REF_WIDTH}>
            <LiveSaveContext.Provider value={save}>
              <LiveDesk s={page} onRegister={onRegister} />
            </LiveSaveContext.Provider>
          </RefScale>
        </PageScroll>
      </SafeAreaView>
    </LightOnly>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Brand.surface },
  page: { backgroundColor: Maple.blueSoft },
});
