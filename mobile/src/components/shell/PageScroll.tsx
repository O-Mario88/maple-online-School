import { usePathname } from 'expo-router';
import { type ComponentRef, createContext, lazy, type Ref, Suspense, useContext } from 'react';
import { Platform, ScrollView, type ScrollViewProps, StyleSheet, View } from 'react-native';

import { hasSiteFooter, isPublicFooterPath } from '@/lib/public-footer';

import { MAIN_ID } from './skip-target';

/**
 * The footer loads after the page (its own script), so its code and store/social art stay off the
 * first load. It sits below the fold, so nothing visible waits for it.
 */
const SiteFooter = lazy(() => import('@/features/public/SiteFooter').then((m) => ({ default: m.SiteFooter })));

/** True inside a page's scroll, so a scroll within it doesn't add a second footer. */
const InPage = createContext(false);

type PageScrollProps = ScrollViewProps & {
  ref?: Ref<ComponentRef<typeof ScrollView>>;
  /** False for a scroll beside the page, such as a frame's side rail: it isn't the page's main region. */
  landmark?: boolean;
};

/**
 * A page's main scroll. In a web browser it ends with the site footer (full on public pages, compact
 * legal bar on signed-in tools); in the iOS and Android apps it is a plain ScrollView. A scroll inside
 * it, a sideways one, and full-screen rooms get no footer.
 */
export function PageScroll({ children, contentContainerStyle, landmark = true, ...props }: PageScrollProps) {
  const nested = useContext(InPage);
  const path = usePathname();
  // The page's own scroll is its main region (audit D-41): screen readers list it, and the skip link lands there.
  const main = Platform.OS === 'web' && !nested && !props.horizontal;
  const role = main && landmark ? { role: 'main' as const, nativeID: MAIN_ID } : {};
  if (!main || !hasSiteFooter(path)) {
    const scroll = (
      <ScrollView {...props} contentContainerStyle={contentContainerStyle} {...role}>
        {children}
      </ScrollView>
    );
    return main ? <InPage.Provider value>{scroll}</InPage.Provider> : scroll;
  }
  const compact = !isPublicFooterPath(path);
  // The page's own content style moves onto an inner box, so the footer runs the full width beneath it.
  return (
    <InPage.Provider value>
      <ScrollView {...props} contentContainerStyle={styles.grow}>
        <View {...role} style={[styles.grow, contentContainerStyle]}>
          {children}
        </View>
        <Suspense fallback={null}>
          <SiteFooter compact={compact} />
        </Suspense>
      </ScrollView>
    </InPage.Provider>
  );
}

const styles = StyleSheet.create({
  grow: { flexGrow: 1 },
});
