import { usePathname } from 'expo-router';
import { type ComponentRef, createContext, lazy, type Ref, Suspense, useCallback, useContext } from 'react';
import { Platform, ScrollView, type ScrollViewProps, StyleSheet, View } from 'react-native';

import { hasSiteFooter, isPublicFooterPath } from '@/lib/public-footer';

import { MAIN_ID } from './skip-target';
import { useTypingInView } from './useTypingInView';

/**
 * The footer loads after the page (its own script), so its code and store/social art stay off the
 * first load. It sits below the fold, so nothing visible waits for it.
 */
const SiteFooter = lazy(() => import('@/features/public/SiteFooter').then((m) => ({ default: m.SiteFooter })));

/** How often a scrolling page says where it is. */
const SCROLL_NOTED_MS = 100;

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
 * On an iPhone it makes room for the keyboard and brings the box being typed in into view.
 */
export function PageScroll(props: PageScrollProps) {
  return Platform.OS === 'ios' && !props.horizontal ? <IosScroll {...props} /> : <Scroll {...props} />;
}

/** A page's scroll that never ends with the site footer, for a page with a chat in it: the message box stays in sight. */
export function TypingScroll(props: PageScrollProps) {
  return Platform.OS === 'ios' ? <IosScroll {...props} /> : <ScrollView keyboardShouldPersistTaps="handled" {...props} />;
}

/** The page on an iPhone: it keeps the box being typed in above the keyboard. */
function IosScroll({ ref, onScroll, onContentSizeChange, onFocus, ...props }: PageScrollProps) {
  const { take, scrolled, look } = useTypingInView();
  const both = useCallback(
    (scroll: ComponentRef<typeof ScrollView> | null) => {
      take(scroll);
      if (typeof ref === 'function') ref(scroll);
      else if (ref) ref.current = scroll;
    },
    [ref, take],
  );
  return (
    <Scroll
      automaticallyAdjustKeyboardInsets
      scrollEventThrottle={SCROLL_NOTED_MS}
      {...props}
      ref={both}
      onScroll={(e) => {
        scrolled(e.nativeEvent.contentOffset.y);
        onScroll?.(e);
      }}
      onContentSizeChange={(width, height) => {
        look();
        onContentSizeChange?.(width, height);
      }}
      onFocus={(e) => {
        look();
        onFocus?.(e);
      }}
    />
  );
}

function Scroll({ children, contentContainerStyle, landmark = true, ...props }: PageScrollProps) {
  const nested = useContext(InPage);
  const path = usePathname();
  // The page's own scroll is its main region (audit D-41): screen readers list it, and the skip link lands there.
  const main = Platform.OS === 'web' && !nested && !props.horizontal;
  const role = main && landmark ? { role: 'main' as const, nativeID: MAIN_ID } : {};
  if (!main || !hasSiteFooter(path)) {
    const scroll = (
      <ScrollView keyboardShouldPersistTaps="handled" {...props} contentContainerStyle={contentContainerStyle} {...role}>
        {children}
      </ScrollView>
    );
    return main ? <InPage.Provider value>{scroll}</InPage.Provider> : scroll;
  }
  const compact = !isPublicFooterPath(path);
  // The page's own content style moves onto an inner box, so the footer runs the full width beneath it.
  return (
    <InPage.Provider value>
      <ScrollView keyboardShouldPersistTaps="handled" {...props} contentContainerStyle={styles.grow}>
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
