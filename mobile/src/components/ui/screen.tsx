/**
 * A page: safe areas, scrolling, a readable content width and the page
 * header (back link, eyebrow, title, subtitle and actions).
 */
import { router } from 'expo-router';
import Head from 'expo-router/head';
import { type ReactNode, useContext } from 'react';
import { Pressable, type StyleProp, StyleSheet, Text, type TextStyle, View, type ViewStyle } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';
import { type Edge, SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Breakpoints, Spacing, type Theme, Type } from '@/constants/theme';
import { useStyles } from '@/hooks/use-styles';
import { createAppContext } from '@/lib/dev-context';
import { PAGE_GUTTER, PAGE_GUTTER_PHONE, PAGE_MAX_WIDTH, PAGE_TOP } from '@/lib/layout';
import { PageScale, pageTitleType } from '@/lib/page-scale';
import { useSwitcher } from '@/lib/switcher-context';
import { PageScroll } from '@/components/shell/PageScroll';
import { PAGE_TITLE } from '@/lib/fonts/type';

export interface ShellState {
  /** True inside the signed-in app shell (sidebar or tab bar). */
  inShell: boolean;
  /** True when the sidebar is showing. */
  wide: boolean;
  /** Width left for the page beside the sidebar; unset means the whole window. */
  contentWidth?: number;
}

export const ShellContext = createAppContext<ShellState>('SHELL', { inShell: false, wide: false });

export function useShell(): ShellState {
  return useContext(ShellContext);
}

/** The width a page has to lay out in: the window, less the sidebar when one is showing. */
export function useContentWidth(): number {
  const { width } = useWindowDimensions();
  return useContext(ShellContext).contentWidth ?? width;
}

interface ScreenProps {
  title?: string;
  subtitle?: string;
  eyebrow?: string;
  /** Shows a Back link above the title. */
  back?: boolean;
  actions?: ReactNode;
  width?: 'narrow' | 'wide';
  /** Drawn edge to edge under the top bar, above the page's content box (a designed page's banner); it lines its own content up with the top bar's. */
  hero?: ReactNode;
  children: ReactNode;
}

const NARROW_WIDTH = 720;

export function Screen({ title, subtitle, eyebrow, back = false, actions, width = 'narrow', hero, children }: ScreenProps) {
  const { styles } = useStyles(makeStyles);
  const shell = useShell();
  // In the shell the tab bar owns the bottom inset and the sidebar the left.
  const edges: Edge[] = shell.inShell ? (shell.wide ? ['top', 'right'] : ['top', 'left', 'right']) : ['top', 'left', 'right', 'bottom'];
  // Every page beside a menu shares the platform's page width (lib/layout), so its title starts where the
  // Accounting page's does. A form or short list keeps a narrow column, starting at that same left edge. A page
  // with nothing beside it (a public page) keeps its narrow column in the middle.
  const narrow = width !== 'wide';
  const leftColumn = narrow && shell.inShell && shell.wide;
  const maxWidth = narrow && !leftColumn ? NARROW_WIDTH : PAGE_MAX_WIDTH;
  const box = [styles.container, shell.wide && styles.containerWide, hero ? styles.underHero : null, { maxWidth }];
  const content = (
    <>
      {back || title ? <PageHeader title={title} subtitle={subtitle} eyebrow={eyebrow} back={back} actions={actions} /> : null}
      {leftColumn ? <View style={styles.column}>{children}</View> : children}
    </>
  );
  return (
    <SafeAreaView style={styles.safe} edges={edges}>
      {/* With a hero the content box sits under it, so the hero alone runs edge to edge. */}
      <PageScroll contentContainerStyle={hero ? undefined : box} keyboardShouldPersistTaps="handled">
        {hero}
        {hero ? <View style={box}>{content}</View> : content}
      </PageScroll>
    </SafeAreaView>
  );
}

/** The narrowest a page's content can be and still take the rail beside it. */
const COLUMNS_MIN_WIDTH = 900;
const RAIL_WIDTH = 360;

interface PageColumnsProps {
  /** What sits at the top of the rail on a laptop, and above the main content on a phone. */
  railTop?: ReactNode;
  /** The rest of the rail on a laptop; below the main content on a phone. */
  rail?: ReactNode;
  children: ReactNode;
}

/**
 * The Accounting page's two columns, the design standard: the page's main content with a 360 rail on its right for
 * totals, notes and the page's actions. On a phone or a narrow window they stack in reading order.
 */
export function PageColumns({ railTop, rail, children }: PageColumnsProps) {
  const { styles } = useStyles(makeStyles);
  const beside = useContentWidth() >= COLUMNS_MIN_WIDTH;
  if (!beside) {
    return (
      <>
        {railTop}
        {children}
        {rail}
      </>
    );
  }
  return (
    <View style={styles.columns}>
      <View style={styles.columnMain}>{children}</View>
      <View style={styles.columnRail}>
        {railTop}
        {rail}
      </View>
    </View>
  );
}

interface PageHeaderProps {
  title?: string;
  subtitle?: string;
  eyebrow?: string;
  back?: boolean;
  actions?: ReactNode;
}

/** The current mode with a swap arrow; opens the role and school switcher. Renders nothing outside the app shell. */
export function ModeButton({ onDark = false }: { onDark?: boolean }) {
  const { theme, styles } = useStyles(makeStyles);
  const switcher = useSwitcher();
  if (!switcher) return null;
  return (
    <Pressable
      onPress={switcher.open}
      style={({ hovered }) => [styles.mode, onDark && styles.modeDark, hovered && styles.modeHover]}
      accessibilityRole="button"
      accessibilityLabel={`${switcher.label}. Switch mode`}>
      <Text style={[styles.modeText, onDark && styles.modeTextDark]} numberOfLines={1}>
        {switcher.label}
      </Text>
      <Icon name="swap" size={15} color={onDark ? theme.sidebarText : theme.accentText} />
    </Pressable>
  );
}

/**
 * Whether a page draws the standard's laptop sizes. A page outside the app shell has no sidebar to tell it which,
 * so it follows the window.
 */
function useLaptopPage(): boolean {
  const { wide, inShell } = useShell();
  const { width } = useWindowDimensions();
  return inShell ? wide : width >= Breakpoints.wide;
}

/**
 * The Accounting page's title for a page that writes its own heading: 32 on a laptop and 27 on a phone on screen,
 * bold, whatever scale the page is drawn at (a page inside `RefScale` is laid out at one width and scaled). Put it
 * last in the title's style; it has no colour.
 */
export function usePageTitle(): TextStyle {
  return pageTitleType(useLaptopPage(), useContext(PageScale));
}

/**
 * A page's heading (its h1) in the Accounting page's title type. It reads the page's scale where it is drawn, so a
 * page that wraps itself in a scaled frame writes its title with this instead of `usePageTitle()`.
 */
export function PageTitle({ style, lines, children }: { style?: StyleProp<TextStyle>; lines?: number; children: ReactNode }) {
  const type = usePageTitle();
  return (
    <Text style={[style, type]} numberOfLines={lines} {...PAGE_TITLE}>
      {children}
    </Text>
  );
}

/**
 * The Accounting page's title and page box, for a page that draws its own header and scroll instead of `Screen`:
 * a 32 title on a laptop and 27 on a phone, in a box 26 in and 22 down beside a menu and 18 in on a phone.
 * The title has no colour of its own; the page gives it one.
 */
export function useStandardPage(): { laptop: boolean; title: TextStyle; box: ViewStyle } {
  const laptop = useLaptopPage();
  return { laptop, title: laptop ? standardPage.titleLaptop : standardPage.titlePhone, box: laptop ? standardPage.boxLaptop : standardPage.boxPhone };
}

const standardPage = StyleSheet.create({
  titleLaptop: Type.display,
  titlePhone: Type.displayPhone,
  boxLaptop: { paddingHorizontal: PAGE_GUTTER, paddingTop: PAGE_TOP },
  boxPhone: { paddingHorizontal: PAGE_GUTTER_PHONE, paddingTop: Spacing.three },
});

export function PageHeader({ title, subtitle, eyebrow, back, actions }: PageHeaderProps) {
  const { theme, styles } = useStyles(makeStyles);
  const { wide } = useShell();
  const largeTitle = useLaptopPage();
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <View style={styles.header}>
      {back ? (
        <Pressable
          onPress={goBack}
          style={({ hovered }) => [styles.back, hovered && styles.backHover]}
          accessibilityRole="link"
          accessibilityLabel="Back"
          hitSlop={8}>
          <Icon name="chevronLeft" size={16} color={theme.textSecondary} />
          <Text style={styles.backText}>Back</Text>
        </Pressable>
      ) : null}
      {/* Phones put the title first and the mode button and actions on their own row under it. */}
      <View style={wide ? styles.titleRow : styles.titleStack}>
        <View style={wide ? styles.titleBlock : styles.titleBlockStack}>
          {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
          {title ? (
            <>
              {/* The page's heading names its browser tab too (audit D-40). */}
              <Head>
                <title>{`${title} · Maple`}</title>
              </Head>
              <Text style={largeTitle ? styles.title : styles.titlePhone} {...PAGE_TITLE}>
                {title}
              </Text>
            </>
          ) : null}
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        <View style={styles.actions}>
          <ModeButton />
          {actions}
        </View>
      </View>
    </View>
  );
}

function makeStyles(t: Theme) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: t.background },
    container: {
      paddingHorizontal: PAGE_GUTTER_PHONE,
      paddingTop: Spacing.three,
      paddingBottom: Spacing.six,
      gap: Spacing.four,
      width: '100%',
      alignSelf: 'center',
    },
    containerWide: { paddingHorizontal: PAGE_GUTTER, paddingTop: PAGE_TOP },
    column: { width: '100%', maxWidth: NARROW_WIDTH, alignSelf: 'flex-start', gap: Spacing.four },
    columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three },
    columnMain: { flex: 1, minWidth: 0, gap: Spacing.three },
    columnRail: { width: RAIL_WIDTH, flexShrink: 0, gap: Spacing.three },
    underHero: { paddingTop: Spacing.three },
    header: { gap: Spacing.two },
    back: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.one,
      alignSelf: 'flex-start',
      paddingVertical: Spacing.one,
      paddingRight: Spacing.two,
      borderRadius: 6,
    },
    backHover: { backgroundColor: t.backgroundSelected },
    backText: { ...Type.small, fontWeight: '600', color: t.textSecondary },
    titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: Spacing.three },
    titleStack: { gap: Spacing.three },
    // In the phone column the title block sizes to its text (the row's flex-basis would collapse it on iOS).
    titleBlockStack: { gap: Spacing.one },
    titleBlock: { flexGrow: 1, flexShrink: 1, flexBasis: 280, gap: Spacing.one },
    eyebrow: { ...Type.overline, color: t.accentText },
    title: { ...Type.display, color: t.text },
    titlePhone: { ...Type.displayPhone, color: t.text },
    subtitle: { ...Type.body, color: t.textSecondary },
    actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
    mode: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, maxWidth: 240, minHeight: 36, paddingHorizontal: Spacing.three, borderRadius: 999, borderWidth: 1, borderColor: t.border, backgroundColor: t.backgroundElement },
    modeDark: { alignSelf: 'stretch', justifyContent: 'space-between', borderRadius: 10, borderColor: t.sidebarElement, backgroundColor: t.sidebarElement },
    modeHover: { opacity: 0.85 },
    modeText: { ...Type.small, fontWeight: '600', color: t.accentText, flexShrink: 1 },
    modeTextDark: { color: t.sidebarText },
  });
}
