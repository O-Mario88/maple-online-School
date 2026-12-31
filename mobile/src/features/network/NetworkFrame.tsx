/**
 * School Network's own frame on wide screens (the Nov 2026 references): a navy rail with the network's
 * name, the signed-in person (with a role switcher where they have more than one role), the role's menu
 * in sections and a promo card; and a top bar with search, alerts, Create and the account.
 */
import { router, type Href } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { MapleLogo } from '@/components/brand/MapleLogo';
import { Icon } from '@/components/icon';
import { Image, type Picture } from '@/components/picture';
import { PageScroll } from '@/components/shell/PageScroll';
import { Button, IconButton, Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { useCanOpen, useOptionalCanOpen } from '@/lib/access/use-role';
import type { IconName } from '@/lib/icons';
import type { NavItem, NavSection } from '@/lib/network/feed';
import { useSwitcher } from '@/lib/switcher-context';

import { NetworkSearch } from './NetworkSearch';

const useSafeCanOpen = typeof useOptionalCanOpen === 'function' ? useOptionalCanOpen : useCanOpen;

export type NetNavItem = NavItem;

export interface RailPromo {
  title: string;
  body?: string;
  checks?: readonly string[];
  action?: string;
  art: Picture;
  icon?: IconName;
}

interface NetworkFrameProps {
  person: { name: string; role: string; avatar: Picture };
  /** The top bar's account when it isn't the person (a school's own account). */
  account?: { name: string; avatar: Picture; role?: string };
  sections: readonly NavSection[];
  active: string;
  search: string;
  roles?: readonly { label: string; icon: IconName }[];
  promo?: RailPromo;
  create?: boolean;
  onCreate?: () => void;
  onPromo?: () => void;
  /** Opens a menu item; defaults to going to its page. */
  onNav?: (item: NavItem) => void;
  children: ReactNode;
}

const RAIL_WIDTH = 248;
const AVATAR = 44;
const AVATAR_SMALL = 38;
const CREST = 24;
const PROMO_ART = 96;

function Brand() {
  return (
    <View style={s.brand}>
      <MapleLogo onDark markOnly size={40} />
      <View style={s.flex}>
        <Text style={s.brandName}>{'Maple\nSchool Network'}</Text>
        <Text style={s.brandSlogan}>The Global Education Community</Text>
      </View>
    </View>
  );
}

function RoleSwitch({ person, roles }: { person: NetworkFrameProps['person']; roles?: NetworkFrameProps['roles'] }) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState(person.role);
  const head = (
    <View style={s.person}>
      <Image decorative source={person.avatar} style={s.avatar} contentFit="cover" />
      <View style={s.flex}>
        <Text style={s.personName}>{person.name}</Text>
        <View style={s.roleRow}>
          <Text style={s.personRole}>{current}</Text>
          <Icon name="chevronDown" size={12} color={Maple.onBlueMuted} />
        </View>
      </View>
      {roles ? <Icon name={open ? 'chevronUp' : 'chevronDown'} size={16} color={Maple.white} /> : null}
    </View>
  );
  return (
    <View style={s.railPerson}>
      {roles ? (
        <Tap onPress={() => setOpen((o) => !o)} hint="Opens the role switcher" style={s.personTap} hoverStyle={s.navHover}>
          {head}
        </Tap>
      ) : (
        head
      )}
      {open && roles ? (
        <View style={s.switch} accessibilityRole="menu">
          <Text style={s.switchTitle}>Switch Role</Text>
          {roles.map((r) => {
            const on = r.label === current;
            return (
              <Tap key={r.label} onPress={() => setCurrent(r.label)} role="button" selected={on} label={`Switch to ${r.label}`} style={[s.switchRow, on && s.switchOn]} hoverStyle={s.switchHover}>
                <Icon name={r.icon} size={16} color={Maple.navy} />
                <Text style={s.switchText}>{r.label}</Text>
                {on ? <Icon name="check" size={16} color={Maple.blueText} /> : null}
              </Tap>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

function Promo({ promo, onPress }: { promo: RailPromo; onPress?: () => void }) {
  return (
    <View style={s.promo}>
      <Image decorative source={promo.art} style={s.promoArt} contentFit="cover" />
      {promo.icon ? <Icon name={promo.icon} size={28} color={Maple.goldSoft} /> : null}
      <Text style={s.promoTitle}>{promo.title}</Text>
      {promo.body ? <Text style={s.promoBody}>{promo.body}</Text> : null}
      {promo.checks?.map((c) => (
        <View key={c} style={s.promoCheck}>
          <Icon name="check" size={14} color={Maple.goldSoft} />
          <Text style={s.promoBody}>{c}</Text>
        </View>
      ))}
      {promo.action ? (
        <View style={s.promoAction}>
          <Button label={promo.action} icon="arrowRight" variant="accent" compact onPress={onPress ?? (() => undefined)} />
        </View>
      ) : null}
    </View>
  );
}

function Account({ account, onPress }: { account: NonNullable<NetworkFrameProps['account']>; onPress?: () => void }) {
  return (
    <Tap style={s.account} onPress={onPress ?? (() => undefined)} role="button" hint="Switch account or mode">
      <Image decorative source={account.avatar} style={s.avatarS} contentFit="cover" />
      <View>
        <Text style={s.accountName}>{account.name}</Text>
        {account.role ? <Text style={s.accountRole}>{account.role}</Text> : null}
      </View>
      <Icon name="chevronDown" size={14} color={Maple.secondary} />
    </Tap>
  );
}

export function NetworkFrame({ person, account, sections, active, search, roles, promo, create, onCreate, onPromo, onNav, children }: NetworkFrameProps) {
  const switcher = useSwitcher();
  const may = useSafeCanOpen();
  const open = (item: NavItem) => (onNav ? onNav(item) : router.push(item.href as Href));
  return (
    <View style={s.root}>
      <PageScroll style={s.rail} contentContainerStyle={s.railInner} landmark={false}>
        <Brand />
        <RoleSwitch person={person} roles={roles} />
        {sections.map((sec, i) => {
          const visibleItems = sec.items.filter((item) => !may || may(item.href));
          if (visibleItems.length === 0) return null;
          return (
            // Each section is a set of links, so it is a navigation landmark; a menu may hold only menu items.
            <View key={sec.title ?? i} style={i > 0 ? s.section : undefined} accessibilityRole="navigation" accessibilityLabel={sec.title ?? 'Network'}>
              {sec.title ? <Text style={s.sectionTitle}>{sec.title}</Text> : null}
              {visibleItems.map((item) => {
                const on = item.key === active;
                return (
                  <Tap
                    key={item.key}
                    onPress={() => open(item)}
                    role="link"
                    selected={on}
                    style={[s.navItem, on && s.navOn]}
                    hoverStyle={s.navHover}>
                    {item.crest ? <Image decorative source={item.crest} style={s.crest} contentFit="contain" /> : <Icon name={item.icon} size={19} color={Maple.white} />}
                    <Text style={s.navText}>{item.label}</Text>
                    {item.count ? (
                      <View style={s.count}>
                        <Text style={s.countText}>{item.count}</Text>
                      </View>
                    ) : null}
                  </Tap>
                );
              })}
            </View>
          );
        })}
        {promo ? <Promo promo={promo} onPress={onPromo} /> : null}
      </PageScroll>
      <View style={s.main}>
        <View style={s.top}>
          <View style={s.search}>
            <NetworkSearch label={search} />
          </View>
          <View style={s.flex} />
          <IconButton icon="bell" label="Notifications" onPress={() => router.push('/inbox')} />
          <IconButton icon="chat" label="Messages" onPress={() => router.push('/messages')} />
          {create ? <Button label="Create" icon="plus" onPress={onCreate ?? (() => undefined)} /> : null}
          <Account account={account ?? { name: person.name, avatar: person.avatar, role: person.role }} onPress={switcher?.open} />
        </View>
        <PageScroll contentContainerStyle={s.page}>{children}</PageScroll>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  root: { flex: 1, flexDirection: 'row', backgroundColor: Maple.canvas },
  rail: { width: RAIL_WIDTH, flexGrow: 0, backgroundColor: Maple.navy },
  railInner: { paddingHorizontal: Space.md, paddingTop: Space.lg, paddingBottom: Space.xl },
  brand: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingHorizontal: Space.xxs, marginBottom: Space.lg },
  brandName: { ...TypeScale.cardTitle, color: Maple.white, fontWeight: '700' },
  brandSlogan: { ...TypeScale.meta, color: Maple.onBlueMuted, marginTop: 2 },
  railPerson: { paddingBottom: Space.md, marginBottom: Space.sm, borderBottomWidth: 1, borderBottomColor: Maple.onBlueLine },
  personTap: { borderRadius: Radii.control, padding: Space.xxs },
  person: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  avatar: { width: AVATAR, height: AVATAR, borderRadius: Radii.pill },
  avatarS: { width: AVATAR_SMALL, height: AVATAR_SMALL, borderRadius: Radii.pill },
  personName: { ...TypeScale.label, color: Maple.white, fontWeight: '700' },
  personRole: { ...TypeScale.meta, color: Maple.onBlueMuted },
  roleRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  switch: { marginTop: Space.sm, backgroundColor: Maple.surface, borderRadius: Radii.card, padding: Space.xs },
  switchTitle: { ...TypeScale.meta, color: Maple.secondary, paddingHorizontal: Space.xs, paddingVertical: Space.xxs },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 36, paddingHorizontal: Space.xs, borderRadius: Radii.control },
  switchOn: { backgroundColor: Maple.blueSoft },
  switchHover: { backgroundColor: Maple.blueSoft },
  switchText: { ...TypeScale.label, color: Maple.navy, flex: 1 },
  section: { marginTop: Space.md, paddingTop: Space.md, borderTopWidth: 1, borderTopColor: Maple.onBlueLine },
  sectionTitle: { ...TypeScale.eyebrow, color: Maple.onBlueMuted, paddingHorizontal: Space.xs, marginBottom: Space.xs },
  navItem: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 42, paddingHorizontal: Space.sm, borderRadius: Radii.control, marginBottom: 2 },
  navOn: { backgroundColor: Maple.onBlueTint },
  navHover: { backgroundColor: Maple.onBlueTint },
  navText: { ...TypeScale.nav, color: Maple.white, flex: 1 },
  crest: { width: CREST, height: CREST },
  count: {
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: Radii.pill,
    backgroundColor: Maple.blue,
    borderWidth: 1,
    borderColor: Maple.onBlueLine,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: { ...TypeScale.meta, color: Maple.white, fontWeight: '700' },
  promo: { marginTop: Space.lg, padding: Space.md, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.goldSoft, overflow: 'hidden', gap: Space.xs },
  promoArt: { position: 'absolute', right: 0, bottom: 0, width: PROMO_ART, height: PROMO_ART, opacity: 0.35 },
  promoTitle: { ...TypeScale.displayCard, color: Maple.white },
  promoBody: { ...TypeScale.meta, color: Maple.onBlueMuted, flexShrink: 1 },
  promoCheck: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  promoAction: { marginTop: Space.xs, alignSelf: 'flex-start' },
  main: { flex: 1 },
  // Above the page, so what the search box finds lies over it.
  top: {
    zIndex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    paddingHorizontal: Space.lg,
    paddingVertical: Space.sm,
    backgroundColor: Maple.surface,
    borderBottomWidth: 1,
    borderBottomColor: Maple.border,
  },
  search: { flex: 3, maxWidth: 620 },
  account: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, marginLeft: Space.xs },
  accountName: { ...TypeScale.label, color: Maple.navy, fontWeight: '700' },
  accountRole: { ...TypeScale.meta, color: Maple.secondary },
  page: { padding: Space.lg, gap: Space.lg },
});
