/**
 * The frame Users & Growth's four pages share (Edwin's references, 21 Dec 2026): the breadcrumb bar and page tabs beside the
 * Command sidebar on a computer, and the navy Maple Command bar over the tabs on a phone or tablet.
 */
import { type Href, router } from 'expo-router';
import { type ComponentRef, type ReactNode, type RefObject, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NavDrawer } from '@/components/shell/LearnerChrome';
import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { Growth, Maple, Radii, Space, TabIndicator } from '@/constants/maple';
import { CommandDesk, type CmdMe } from '@/features/command/kit/CommandFrame';
import { COMMAND_NAV_ITEMS } from '@/features/command/navigation/command-navigation';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { HIDDEN } from '@/lib/hidden';
import { usePhoneApp } from '@/lib/phone-app';

import { PickMenu } from './PickMenu';
import { type Period, periodLabel, WINDOWS } from './usersGrowth';

/** The pages in tab order, by their menu entry; a page the menu doesn't offer yet can't be opened. */
const PAGES = ['users-management', 'users-engagement', 'users-retention', 'users-regions'].map((id) => COMMAND_NAV_ITEMS.find((i) => i.id === id)!);
export type GrowthPage = 'User Management' | 'Engagement' | 'Retention' | 'Regions';
/** Below this width the first tab's name shortens to fit. */
const PHONE = 600;
const BAR = 50;

function DataPill({ sample }: { sample: boolean | null }) {
  if (sample === null) return null;
  return (
    <View style={s.pill}>
      <View style={s.dot} />
      <Text style={s.pillText}>{sample ? 'Demo data' : 'Live data'}</Text>
    </View>
  );
}

export interface FrameProps<D extends Period> {
  me: CmdMe;
  page: GrowthPage;
  /** The database holds the sample school; null until it is known. */
  sample: boolean | null;
  days: D;
  onDays: (d: D) => void;
  /** The periods on offer, when they aren't the usual three. */
  periods?: readonly { key: Period; label: string }[];
  /** Left out while there is nothing to export yet. */
  onExport?: () => void;
  /** What a computer's page offers beside its title. */
  action?: ReactNode;
  /** The phone page's scroller, for a page that brings a part of itself into view. */
  scroller?: RefObject<ComponentRef<typeof ScrollView> | null>;
  children: ReactNode;
}

const open = (href: string) => router.push(href as Href);

export function GrowthDesk<D extends Period>({ me, page, sample, days, onDays, periods = WINDOWS, onExport, action, children }: FrameProps<D>) {
  const top = (
    <View style={s.top}>
      <View style={s.crumbs}>
        <Tap role="link" label="Command" onPress={() => open('/command/overview')} hoverStyle={s.fade}>
          <Text style={s.root}>Command</Text>
        </Tap>
        <Text aria-hidden style={s.slash}>/</Text>
        <Text style={s.crumb}>Users & Growth</Text>
        <View style={s.fill} />
        <DataPill sample={sample} />
        <PickMenu label={`Period: ${periodLabel(days)}`} picks={periods} chosen={days} onPick={(k) => onDays(k as D)}>
          <View style={s.period}>
            <Text style={s.periodText}>{periodLabel(days)}</Text>
            <Icon name="chevronDown" size={16} color={Maple.navy} />
          </View>
        </PickMenu>
        <Tap label="Export CSV" disabled={!onExport} onPress={() => onExport?.()} style={s.export} hoverStyle={s.exportHover}>
          <Icon name="download" size={18} color={Maple.white} />
          <Text style={s.exportText}>Export CSV</Text>
        </Tap>
      </View>
      <View style={s.tabs} accessibilityRole="tablist">
        {PAGES.map((p, i) => {
          const on = p.label === page;
          const ready = p.status === 'available';
          return (
            <View key={p.id} style={s.tabCell}>
              {i > 0 ? <View style={s.tabRule} /> : null}
              <Tap role="tab" label={p.label} selected={on} disabled={!ready} onPress={() => open(p.href)} style={[s.tab, on && s.tabOn]} hoverStyle={s.fade}>
                <Text style={[s.tabText, on && s.tabTextOn]}>{p.label}</Text>
              </Tap>
            </View>
          );
        })}
      </View>
    </View>
  );
  return (
    <CommandDesk me={me} search="" active="Users & Growth" sub={page} top={top}>
      <View style={s.head}>
        <Text style={s.title} {...PAGE_TITLE}>
          {page}
        </Text>
        {action}
      </View>
      {children}
    </CommandDesk>
  );
}

/** The phone's navy bar: the menu (not in the phone apps, where the bottom bar and More are it), whose data this is, and the alerts. */
function NavyBar({ me, sample }: { me: CmdMe; sample: boolean | null }) {
  const insets = useSafeAreaInsets();
  const [menu, setMenu] = useState(false);
  const phoneApp = usePhoneApp();
  return (
    <View style={[s.navy, { paddingTop: insets.top, height: BAR + insets.top }]} role="banner">
      {phoneApp ? null : (
        <Tap label="Menu" onPress={() => setMenu(true)} style={s.navyTap} hoverStyle={s.fade}>
          <Icon name="menu" size={20} color={Maple.white} />
        </Tap>
      )}
      <View style={[s.navyMid, phoneApp && s.navyMidApp]}>
        <Text style={s.navyTitle}>Maple Command</Text>
      </View>
      {sample === null ? null : (
        <View style={s.navyPill}>
          <Text style={s.navyPillText}>{sample ? 'Demo data' : 'Live data'}</Text>
        </View>
      )}
      <View style={s.navyEnd}>
        <Tap label={me.notifications ? `Notifications, ${me.notifications} unread` : 'Notifications'} onPress={() => open('/inbox')} style={s.navyTap} hoverStyle={s.fade}>
          <Icon name="bell" size={20} color={Maple.white} />
          {me.notifications ? <View style={s.unread} {...HIDDEN} /> : null}
        </Tap>
      </View>
      {phoneApp ? null : <NavDrawer open={menu} onClose={() => setMenu(false)} />}
    </View>
  );
}

export function GrowthPhone<D extends Period>({ me, page, sample, days, onDays, periods = WINDOWS, onExport, scroller, children }: FrameProps<D>) {
  const { width } = useWindowDimensions();
  const phone = width < PHONE;
  return (
    <View style={s.phone}>
      <NavyBar me={me} sample={sample} />
      <ScrollView automaticallyAdjustKeyboardInsets ref={scroller} contentContainerStyle={[s.scroll, !phone && s.scrollTablet]} keyboardShouldPersistTaps="handled">
        <View style={s.phoneTabs} accessibilityRole="tablist">
          {PAGES.map((p) => {
            const on = p.label === page;
            const name = phone && p.id === 'users-management' ? 'Users' : p.label;
            return (
              <Tap key={p.id} role="tab" label={name} selected={on} disabled={p.status !== 'available'} onPress={() => open(p.href)} style={[s.phoneTab, on && s.tabOn]} hoverStyle={s.fade}>
                <Text style={[phone ? s.phoneTabText : s.tabText, on && s.tabTextOn]}>{name}</Text>
              </Tap>
            );
          })}
        </View>
        <View style={s.phoneHead}>
          <Text style={[s.title, s.fill, phone && s.titlePhone]} {...PAGE_TITLE}>
            {page}
          </Text>
          <PickMenu label={`Period: ${periodLabel(days)}`} picks={periods} chosen={days} onPick={(k) => onDays(k as D)}>
            <View style={s.phonePeriod}>
              <Text style={s.phonePeriodText}>{periodLabel(days)}</Text>
              <Icon name="chevronDown" size={12} color={Maple.navy} />
            </View>
          </PickMenu>
          <Tap label="Export CSV" disabled={!onExport} onPress={() => onExport?.()} style={s.phoneExport} hoverStyle={s.exportHover}>
            <Icon name="download" size={18} color={Maple.white} />
          </Tap>
        </View>
        {children}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  fade: { opacity: 0.7 },
  top: { backgroundColor: Maple.subtle },
  crumbs: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, height: 52, paddingHorizontal: Space.lg, borderBottomWidth: 1, borderBottomColor: Maple.border },
  root: { fontSize: 17, lineHeight: 24, fontWeight: '700', color: Maple.navy },
  slash: { fontSize: 16, lineHeight: 24, color: Maple.muted },
  crumb: { fontSize: 15.5, lineHeight: 24, color: Maple.navy },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 31, paddingHorizontal: 11, borderRadius: Radii.control, backgroundColor: Growth.mint },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Growth.mintDot },
  pillText: { fontSize: 14, lineHeight: 20, fontWeight: '500', color: Maple.navy },
  period: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: 160, height: 34, marginLeft: Space.xs, paddingHorizontal: Space.md, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  periodText: { fontSize: 14.5, lineHeight: 20, fontWeight: '500', color: Maple.navy },
  export: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, height: 34, paddingHorizontal: Space.md, borderRadius: Radii.control, backgroundColor: Maple.blue },
  exportHover: { backgroundColor: Maple.blueHover },
  exportText: { fontSize: 14.5, lineHeight: 20, fontWeight: '600', color: Maple.white },
  tabs: { flexDirection: 'row', height: 46, paddingHorizontal: Space.lg, borderBottomWidth: 1, borderBottomColor: Maple.border },
  tabCell: { flexDirection: 'row', alignItems: 'center' },
  tabRule: { width: 1, height: 19, marginHorizontal: Space.sm, backgroundColor: Maple.border },
  tab: { height: 46, paddingHorizontal: 10, justifyContent: 'center', borderBottomWidth: TabIndicator.thickness, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: Maple.navy },
  tabText: { fontSize: 15, lineHeight: 20, color: Maple.body },
  tabTextOn: { fontWeight: '700', color: Maple.navy },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.4, color: Maple.navy, paddingHorizontal: 4 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titlePhone: { fontSize: 20, lineHeight: 28, paddingHorizontal: 0 },
  phone: { flex: 1, backgroundColor: Maple.canvas },
  scroll: { paddingHorizontal: Space.sm, paddingBottom: Space.xl, gap: Space.md },
  scrollTablet: { paddingHorizontal: Space.xl },
  navy: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Space.xs, backgroundColor: Maple.navyDeep },
  navyTap: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  navyMid: { flex: 1, alignItems: 'center' },
  // In line with the page's own heading.
  navyMidApp: { alignItems: 'flex-start', paddingLeft: Space.xs },
  navyTitle: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: Maple.white },
  navyPill: { height: 24, justifyContent: 'center', paddingHorizontal: 9, borderRadius: 6, backgroundColor: Growth.mint },
  navyPillText: { fontSize: 12.5, lineHeight: 16, fontWeight: '600', color: Growth.mintText },
  navyEnd: { minWidth: 70, alignItems: 'flex-end' },
  unread: { position: 'absolute', top: 8, right: 9, width: 8, height: 8, borderRadius: 4, backgroundColor: Maple.error },
  phoneTabs: { flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: Maple.border },
  phoneTab: { minHeight: 46, paddingHorizontal: 2, justifyContent: 'center', borderBottomWidth: TabIndicator.thickness, borderBottomColor: 'transparent' },
  phoneTabText: { fontSize: 12.5, lineHeight: 18, color: Maple.body },
  phoneHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  phonePeriod: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 34, paddingHorizontal: 9, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  phonePeriodText: { fontSize: 12.5, lineHeight: 18, fontWeight: '600', color: Maple.navy },
  phoneExport: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control, backgroundColor: Maple.blue },
});
