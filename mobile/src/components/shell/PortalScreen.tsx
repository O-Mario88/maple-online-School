import { type ReactNode, useContext, useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { ShellContext, useShell } from '@/components/ui';
import { useParentFrame } from '@/features/parent/frame-api';
import { PARENT_NAV, ParentSideNav, ParentTopBar, PORTAL_TOP_HEIGHT, SchoolTopBar } from '@/features/portal/PortalFrame';
import { CANVAS, DESK_MIN_WIDTH } from '@/features/portal/tokens';
import { ADMIN_NAV, type AdminMe, useAdminMe } from '@/features/school/kit/AdminKit';
import { UnifiedSchoolSidebar } from '@/features/school/navigation/SchoolSidebar';
import { createAppContext } from '@/lib/dev-context';
import { mockData } from '@/lib/mock';
import { activeLabel, type FramePortal, frameSideWidth } from '@/lib/portal-frame';
import { useUiScaleRef } from '@/lib/ui-scale';

/** A real build's school frame: the signed-in name comes from the API, the role as every live admin page labels it. */
const NO_ADMIN: AdminMe = { name: '', role: 'School Administrator', avatar: 0, initial: '', notifications: 0 };

/** Decides, for a page's path, which portal frame the layout draws around it. AppShell provides it. */
export type FrameRule = (path: string, courseId?: string) => FramePortal | null;
export const FrameRuleContext = createAppContext<FrameRule>('FRAME_RULE', () => null);

/**
 * One page of the signed-in stack. On a wide screen, a page in the school or parent portal that doesn't
 * draw its portal's frame gets that frame here, at the same scale as the designed pages, so the top bar
 * and sidebar never change as you move around the portal. The page always sits in the same place in this
 * tree, so a frame appearing or going never rebuilds it. A learner's and a teacher's one header comes
 * from the shell (LearnerChrome), on every page.
 */
export function PortalScreen({ path, courseId, children }: { path: string; courseId?: string; children: ReactNode }) {
  const frameFor = useContext(FrameRuleContext);
  const shell = useShell();
  const { width } = useWindowDimensions();
  const frame = shell.wide ? frameFor(path, courseId) : null;
  // The designed pages scale their frame with the window; this one matches them: it shrinks below their 1536px design.
  const scale = Math.min(1, width / DESK_MIN_WIDTH);
  const side = frame;
  // Each portal's sidebar at its own designed width, so the menu is the same size on every page of the portal.
  const sideWidth = frameSideWidth(side) * scale;
  const inner = useMemo(() => (frame ? { ...shell, contentWidth: width - sideWidth } : shell), [frame, shell, width, sideWidth]);
  return (
    <View style={[styles.root, frame !== null && styles.framed]}>
      {frame ? (
        <ScaledBar scale={scale} width={width} height={PORTAL_TOP_HEIGHT}>
          <FrameTop frame={frame} />
        </ScaledBar>
      ) : null}
      <View style={styles.body}>
        {side ? (
          <ScaledSide scale={scale} width={frameSideWidth(side)}>
            <FrameSide frame={side} path={path} />
          </ScaledSide>
        ) : null}
        <ShellContext.Provider value={inner}>
          <View style={styles.page}>{children}</View>
        </ShellContext.Provider>
      </View>
    </View>
  );
}

function FrameTop({ frame }: { frame: FramePortal }) {
  return frame === 'school' ? <SchoolTop /> : <ParentTop />;
}

/** The school top bar names whoever is signed in, as every admin page does. */
function SchoolTop() {
  const me = useAdminMe(mockData()?.schoolAdmin.me ?? NO_ADMIN);
  return <SchoolTopBar search="Search students, payments, or reports..." me={me} nav={ADMIN_NAV} />;
}

/** Design builds name the sample parent; real builds the signed-in one and their children, from the API. */
function ParentTop() {
  const p = mockData()?.portal.parent;
  const live = useParentFrame(!p);
  const list = p?.children ?? live?.list;
  const me = p?.me ?? live?.me;
  if (!list || !me) return null;
  return <ParentTopBar list={list} me={me} search="Search classes, messages, or resources..." />;
}

function FrameSide({ frame, path }: { frame: FramePortal; path: string }) {
  // The grouped school sidebar the admin pages draw, which reaches every admin page (owner's choice, 16 Dec 2026).
  if (frame === 'school') return <UnifiedSchoolSidebar fallbackActive={activeLabel(ADMIN_NAV, path)} />;
  return <ParentSideNav active={activeLabel(PARENT_NAV, path)} />;
}

/**
 * A top bar drawn at the designs' pixels and scaled to the window. Its height is known, so it needs no
 * measuring (onLayout is not reliable on web here).
 */
function ScaledBar({ scale, width, height, children }: { scale: number; width: number; height: number; children: ReactNode }) {
  const scaled = useUiScaleRef(scale);
  return (
    <View style={[styles.clip, { width, height: height * scale }]}>
      <View ref={scaled} style={[styles.scaled, { width: width / scale, height, transform: [{ scale }] }]}>{children}</View>
    </View>
  );
}

/**
 * The sidebar at the designs' scale, filling the column's height (a percentage, so nothing is measured).
 * It scrolls on its own when the menu is taller than the window; the designed pages scroll it with the page.
 */
function ScaledSide({ scale, width, children }: { scale: number; width: number; children: ReactNode }) {
  const scaled = useUiScaleRef(scale);
  return (
    <View style={[styles.clip, { width: width * scale }]}>
      <ScrollView
        automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
        ref={scaled}
        style={[styles.scaled, styles.sideScroll, { width, height: `${100 / scale}%`, transform: [{ scale }] }]}
        contentContainerStyle={styles.sideContent}
        showsVerticalScrollIndicator={false}>
        {children}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  framed: { backgroundColor: CANVAS },
  body: { flex: 1, flexDirection: 'row' },
  page: { flex: 1, minWidth: 0 },
  clip: { overflow: 'hidden', flexShrink: 0 },
  scaled: { transformOrigin: 'top left' },
  sideScroll: { position: 'absolute', top: 0, left: 0 },
  // A row, so the menu stretches to the column's full height like the designed pages' sidebar.
  sideContent: { flexGrow: 1, flexDirection: 'row' },
});
