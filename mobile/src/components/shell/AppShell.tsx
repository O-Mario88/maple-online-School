import { type Href, router, useGlobalSearchParams, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { type ReactNode, useCallback, useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, EmptyState, ShellContext } from '@/components/ui';
import { Breakpoints, SidebarWidth, Spacing, type Theme } from '@/constants/theme';
import { useStyles } from '@/hooks/use-styles';
import { useAccess } from '@/lib/access/access-context';
import { useCanOpen } from '@/lib/access/use-role';
import { accessRedirect, pageAddress, PRICING } from '@/lib/access/route';
import { pageWidth } from '@/lib/layout';
import { isLiveDesign } from '@/lib/live-designs';
import { mockData } from '@/lib/mock';
import { usePortal } from '@/lib/portal-context';
import { buildLayoutFrame, drawsPortalTabs, hidesAppBars, ownFrame as pageFrame, refusedFrame, USERS_GROWTH_PATHS } from '@/lib/portal-frame';
import { useReaderFocus } from '@/lib/reader-focus';

import { AdBanner } from '@/features/access/AdBanner';
import { TrialStrip } from '@/features/access/TrialStrip';
import { commandTabs, isCommandRefPath } from '@/features/command/kit/CommandFrame';
import { isSchoolRefPath, PortalTabBar, portalTabsFor } from '@/features/portal/PortalFrame';
import { TeacherTabBar } from '@/features/teacher/frame/TeacherTabBar';

import { LearnerHeader, LearnerSidebar, learnerSideWidth, useNavMode } from './LearnerChrome';
import { SignedInPhoneTop } from './PhoneTop';
import { type FrameRule, FrameRuleContext, PortalScreen } from './PortalScreen';
import { Sidebar } from './Sidebar';
import { TabBar } from './TabBar';
import { useSavedChild } from '@/features/parent/frame-api';
import { useParentKind } from '@/features/parent/parent-menu';

/**
 * The signed-in frame: a sidebar beside the page on wide screens, a tab bar
 * under it on phones.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { styles } = useStyles(makeStyles);
  const { width } = useWindowDimensions();
  const wide = width >= Breakpoints.wide;
  const { portal } = usePortal();
  // A parent opens on the child they last chose, on any device (the parent menu's saved state).
  useSavedChild(portal === 'parent');
  const parentKind = useParentKind(portal === 'parent');
  const mode = useNavMode();
  const path = usePathname();
  // A page outside this account's role (typed in, or an old link) shows why instead of opening.
  const may = useCanOpen();
  const forbidden = !may(path);
  const focusOn = useReaderFocus();
  const asked = useGlobalSearchParams<{ id?: string }>();
  const courseId = asked.id;
  // A page the free month no longer covers sends the person to Pricing (or sign-up, browsing free);
  // once the month has ended, the first page of a visit does too. The page stays hidden while it moves.
  const access = useAccess();
  const lock = access.lockFor(path, typeof courseId === 'string' ? courseId : undefined);
  // Opening a page the free allowance opened uses some of this month's allowance. A real lesson or paper is counted by
  // its own page once it has loaded (useCountOpened), so one that isn't there uses nothing.
  const openId = typeof courseId === 'string' ? courseId : undefined;
  const { usesFree, recordFreeOpen } = access;
  const counts = mockData() != null && !lock && usesFree(path, openId);
  useEffect(() => {
    if (counts) recordFreeOpen(path, openId);
  }, [counts, path, openId, recordFreeOpen]);
  const target = accessRedirect({ path, page: pageAddress(path, asked), phase: access.access?.phase ?? null, lock, pricingSeen: access.pricingSeen });
  const locked = target !== null;
  const pricingPage = path === PRICING;
  // School Network draws its own navy frame (rail and top bar) for every role on wide screens.
  const networkPage = path === '/network' || path.startsWith('/network/');
  const ended = access.access?.phase === 'locked';
  const { markPricingSeen } = access;
  useEffect(() => {
    if (target) router.replace(target as Href);
  }, [target]);
  useEffect(() => {
    if (pricingPage && ended) markPricingSeen();
  }, [pricingPage, ended, markPricingSeen]);
  // The frame a designed page draws itself (lib/portal-frame): the learner's reference pages, the parent
  // home, Academics, Messages and Settings, every school-admin and Command page (and the school dashboard),
  // and the teacher's live host console.
  const own = pageFrame(portal, path);
  const parentFrame = own === 'parent';
  const schoolFrame = own === 'school';
  const teacherFrame = own === 'teacher';
  const design = mockData() != null;
  // No app bars, sidebar or overlays: the live rooms (host console and learner classroom) in design builds,
  // and a library book while its reader holds the screen (the phone reader, Focus Reading Mode) in any build.
  const readerFocus = path.startsWith('/learn/library/') && focusOn;
  const hostConsole = path === '/teach/host' || path.startsWith('/teach/live-host');
  const noBars = hidesAppBars({ path, design, locked, readerFocus: focusOn });
  // Every signed-in phone page has the one top bar (Dec 2026), except the full-screen rooms (the live
  // classroom, the host console and a book holding the screen, in any build) and a page that draws its
  // own bars, such as Q&A with Learners.
  const fullScreen = hostConsole || path === '/learn/live-room' || readerFocus || noBars;
  // Users & Growth's pages draw a navy bar of their own over a navy tab bar.
  const navyBars = !wide && !locked && !forbidden && USERS_GROWTH_PATHS.includes(path);
  const phoneTop = !wide && !fullScreen && !navyBars;
  // The phone host console has a dark header: white status bar icons there, the theme's (over the white
  // top bar) everywhere else. Set here from the route so leaving the console always puts them back.
  const darkHeader = navyBars || (!locked && !wide && design && hostConsole);
  // The top bar owns the notch, so the page under it lays out with no top inset of its own.
  const insets = useSafeAreaInsets();
  const pageInsets = useMemo(() => ({ ...insets, top: 0 }), [insets]);
  // A designed page draws its own frame in design builds, and in real builds once it runs on real data.
  const designed = (design || isLiveDesign(path, portal)) && !locked;
  // Every other page in the school and parent portals gets its portal's frame from the layout
  // (PortalScreen), so the frame never swaps as you move around the portal.
  const layout = !locked ? buildLayoutFrame(portal, path, design) : null;
  const { lockFor } = access;
  const phase = access.access?.phase ?? null;
  const pricingSeen = access.pricingSeen;
  // The same decision for any screen of the stack, from its own path (a screen behind this one keeps its frame).
  const frameRule = useCallback<FrameRule>(
    (p, id) => {
      if (accessRedirect({ path: p, phase, lock: lockFor(p, id), pricingSeen }) !== null) return null;
      return buildLayoutFrame(portal, p, design);
    },
    [design, phase, lockFor, pricingSeen, portal],
  );
  // A page the role can't open shows its notice in the account's own frame, not the refused page's.
  const refused = forbidden && !locked;
  const noticeFrame = refused ? refusedFrame(portal) : null;
  const pageOwnsFrame = ((parentFrame || teacherFrame || schoolFrame) && designed) || (networkPage && designed) || layout !== null || noBars;
  const ownFrame = wide && (refused ? noticeFrame !== null : pageOwnsFrame);
  // The unified white top bar / collapsible sidebar for learners and teachers (except full-screen rooms).
  const learnerChrome = wide && (portal === 'learner' || portal === 'teacher') && !ownFrame;
  // An installed app on a computer gets the sidebar; a browser tab gets the top bar.
  const sideWidth = learnerChrome && mode === 'sidebar' ? learnerSideWidth(width) : 0;
  // Every wide page in the shell draws at one width at most (lib/layout) and centres it in its own
  // full-width scroll, so the scrollbar stays at the window edge and the margins scroll the page too.
  const centred = wide && !ownFrame;
  const beside = learnerChrome ? width - sideWidth : width - SidebarWidth;
  const shell = useMemo(
    () => ({ inShell: true, wide, contentWidth: centred ? pageWidth(beside) : undefined }),
    [wide, centred, beside],
  );
  // The live host console doesn't show the shared tab bar: it has its own white one. Every other teacher page has the shared one.
  const teacherRef = teacherFrame && designed;
  // Design builds and live Command routes give Platform Admin one consistent bottom tab bar across Home, Command, and Finance;
  // a school page in the school layout frame gets the school's.
  const portalTabs = drawsPortalTabs(designed, layout) ? (portal === 'command' || isCommandRefPath(path) ? commandTabs(path) : portalTabsFor(portal, path, parentKind)) : null;
  // The menu a wide phone's extra tabs come from: the one whose designed tabs the bar draws.
  const tabsMenu = portal === 'command' || isCommandRefPath(path) ? 'command' : portal === 'parent' && !isSchoolRefPath(path) ? 'parent' : 'school';

  return (
    <ShellContext.Provider value={shell}>
      <FrameRuleContext.Provider value={frameRule}>
        <StatusBar style={darkHeader ? 'light' : 'dark'} />
        {learnerChrome ? <LearnerHeader mode={mode} portal={portal} /> : null}
        {phoneTop ? <SignedInPhoneTop /> : null}
        <View style={[styles.frame, wide && !ownFrame && styles.frameWide]}>
          {learnerChrome ? sideWidth ? <LearnerSidebar portal={portal} /> : null : wide && !ownFrame ? <Sidebar /> : null}
          <View style={styles.content}>
            {/* Wide screens show the free-month strip on top; phones above the tab bar, clear of the notch. */}
            {wide && !noBars && !pricingPage ? <TrialStrip /> : null}
            {wide && !locked ? <AdBanner /> : null}
            <View style={styles.page}>
              {/* The navigator always stays mounted: swapping it out (for the role notice) rebuilt every open page. */}
              <View
                style={styles.page}
                importantForAccessibility={locked || forbidden ? 'no-hide-descendants' : 'auto'}
                accessibilityElementsHidden={locked || forbidden}>
                <SafeAreaInsetsContext.Provider value={phoneTop ? pageInsets : insets}>{children}</SafeAreaInsetsContext.Provider>
              </View>
              {locked ? <View style={styles.paywall} /> : null}
              {refused ? (
                <View style={styles.paywall}>
                  <FrameRuleContext.Provider value={() => noticeFrame}>
                    <PortalScreen path={path}>
                      <View style={styles.notice}>
                        <NotForRole />
                      </View>
                    </PortalScreen>
                  </FrameRuleContext.Provider>
                </View>
              ) : null}
            </View>
            {!wide && !locked ? <AdBanner /> : null}
            {!wide && !noBars && !pricingPage ? <TrialStrip /> : null}
          </View>
          {wide || noBars ? null : teacherRef ? <TeacherTabBar /> : portalTabs ? <PortalTabBar tabs={portalTabs} menu={tabsMenu} navy={navyBars} /> : <TabBar />}
        </View>
      </FrameRuleContext.Provider>
    </ShellContext.Provider>
  );
}

function makeStyles(t: Theme) {
  return StyleSheet.create({
    page: { flex: 1 },
    paywall: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: t.background },
    notice: { padding: Spacing.four },
    frame: { flex: 1, backgroundColor: t.background },
    frameWide: { flexDirection: 'row' },
    content: { flex: 1, minWidth: 0 },
  });
}

/** Shown in place of a page the account's role can't open. */
function NotForRole() {
  return (
    <EmptyState
      icon="lock"
      title="This page isn't part of your account"
      body="It belongs to a different role. If you think you should have it, ask your school's administrator."
      action={<Button label="Go home" variant="secondary" compact onPress={() => router.replace('/')} />}
    />
  );
}
