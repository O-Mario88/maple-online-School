import { type Href, router } from 'expo-router';
import { lazy, Suspense, useContext, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { MapleLogo } from '@/components/brand/MapleLogo';
import { Icon } from '@/components/icon';
import { LanguageMenu } from '@/components/shell/LanguageMenu';
import { Maple } from '@/constants/maple';
import { isServed } from '@/lib/served';
import { InSignedInSite } from '@/lib/signed-in-site';

import { RefScale } from './home/RefScale';
import { REF_WIDTH } from './home/types';
import { Brand } from './palette';

/** The phone menu's sheet loads when the menu first opens, not with the page. */
const Sheet = lazy(() => import('@/components/ui/Sheet').then((m) => ({ default: m.Sheet })));

/** The homepage reference's top bar links, in its order: every public page shows these and no others. */
export const SITE_LINKS = ['Home', 'Subjects', 'Live Classes', 'Curriculums', 'For Schools', 'For Teachers', 'Pricing', 'About'] as const;
/** The section of the site a public page belongs to; its link is marked in the bar. */
export type SiteSection = (typeof SITE_LINKS)[number];
/** From this width the bar is the homepage reference's, scaled to the window as the homepage is; below it, the narrow bar. */
export const SITE_NAV_WIDE = 1200;
/** Below this width Sign in moves into the menu, so logo, Get started and the menu fit a 320px phone. */
const SIGN_IN_MIN = 390;
/** From this width (the larger phones) the narrow bar has its full logo and spacing; below it they tighten so Sign in still fits a 390px iPhone. */
const ROOMY_PHONE = 430;
/** Below this width the logo shows its mark alone, so Get started and the menu fit a 320px phone. */
const NAME_MIN = 360;
/** The wide bar's height at the reference's 1536 wide, and the narrow bar's buttons' height. */
const BAR_HEIGHT = 54;
/** Where the wide bar's logo starts and its last button ends, at the reference's 1536 wide. */
const WIDE_INSET = { left: 71, right: 67 } as const;
/** The narrow bar's side padding, and a small phone's. */
const NARROW_INSET = 14;
const TIGHT_INSET = 12;

/**
 * How far in from the window's left and right edges the top bar's logo starts and its last button ends,
 * so a page can line its content up with the bar.
 */
export function navInsets(width: number): { left: number; right: number } {
  if (width >= SITE_NAV_WIDE) {
    const scale = width / REF_WIDTH;
    return { left: WIDE_INSET.left * scale, right: WIDE_INSET.right * scale };
  }
  const inset = width < ROOMY_PHONE ? TIGHT_INSET : NARROW_INSET;
  return { left: inset, right: inset };
}
const NARROW_CONTROL = 36;

const LINK_ROUTES: Readonly<Record<SiteSection, Href>> = {
  Home: '/welcome',
  Subjects: '/explore',
  'Live Classes': { pathname: '/explore', params: { kind: 'live' } },
  Curriculums: '/curriculums',
  'For Schools': '/schools',
  'For Teachers': '/teachers',
  Pricing: '/pricing',
  About: '/about',
};
/** Breadcrumbs also name catalogue sections that are not in the bar. */
const CRUMB_ROUTES: Readonly<Record<string, Href>> = {
  ...LINK_ROUTES,
  Explore: '/explore',
  'Past Papers': { pathname: '/explore', params: { kind: 'paper' } },
};
/** The bar's links a real build serves (T-06). */
const LINKS = SITE_LINKS.filter((l) => isServed(LINK_ROUTES[l]));
/** Where the logo goes: the homepage, or the start page while a real build has no homepage. */
const HOME: Href = isServed('/welcome') ? '/welcome' : '/';
/** The catalogue search needs the Explore page. */
const SEARCH = isServed('/explore');

/** Where a breadcrumb goes: a section of the site by name, otherwise a catalogue search for its first word. */
export function crumbHref(label: string): Href {
  return CRUMB_ROUTES[label] ?? { pathname: '/explore', params: { q: label.split(' ')[0] } };
}

function Logo({ markOnly = false, narrow = false, tight = false }: { markOnly?: boolean; narrow?: boolean; tight?: boolean }) {
  return (
    <Pressable style={styles.brand} accessibilityRole="link" onPress={() => router.push(HOME)}>
      <MapleLogo markStyle={tight ? styles.leafTight : narrow ? styles.leafNarrow : styles.leaf} markOnly={markOnly} />
    </Pressable>
  );
}

function GetStarted({ narrow = false, tight = false }: { narrow?: boolean; tight?: boolean }) {
  // Get started opens sign-up; browsing free without an account stays on the homepage and the sign-in page.
  return (
    <Pressable style={[styles.start, narrow && styles.btnNarrow, tight && styles.btnTight]} accessibilityRole="button" onPress={() => router.push('/sign-up')}>
      <Text style={[styles.startText, narrow && styles.textNarrow]}>Get started</Text>
    </Pressable>
  );
}

function SignIn({ narrow = false, tight = false }: { narrow?: boolean; tight?: boolean }) {
  return (
    <Pressable style={[styles.signIn, narrow && styles.btnNarrow, tight && styles.btnTight]} accessibilityRole="button" onPress={() => router.push('/sign-in')}>
      <Text style={[styles.signInText, narrow && styles.textNarrow]}>Sign in</Text>
    </Pressable>
  );
}

/** The homepage reference's bar at its own pixels (1536 wide): logo, the section links, search, language and the buttons. */
function WideBar({ active }: { active?: SiteSection }) {
  return (
    <View style={styles.bar} role="banner">
      <Logo />
      <View style={styles.links} accessibilityRole="navigation" accessibilityLabel="Main">
        {LINKS.map((l) => {
          const on = l === active;
          return (
            <Pressable key={l} accessibilityRole="link" accessibilityState={{ selected: on }} style={styles.link} onPress={() => router.push(LINK_ROUTES[l])}>
              <Text style={[styles.linkText, on && styles.linkActive]} numberOfLines={1}>
                {l}
              </Text>
              {on ? <View style={styles.underline} /> : null}
            </Pressable>
          );
        })}
      </View>
      <View style={styles.actions}>
        {SEARCH ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Search" hitSlop={8} style={styles.searchBtn} onPress={() => router.push('/explore')}>
            <Icon name="search" size={18} color={Brand.ink} />
          </Pressable>
        ) : null}
        <LanguageMenu style={styles.lang}>
          <Icon name="globe" size={16} color={Brand.ink} />
          <Text style={styles.linkText}>English</Text>
          <Icon name="chevronDown" size={12} color={Brand.ink} />
        </LanguageMenu>
        <SignIn />
        <GetStarted />
      </View>
    </View>
  );
}

/** Tablets and phones: the logo and the buttons, with the section links in a menu. */
function NarrowBar({ active, width }: { active?: SiteSection; width: number }) {
  const [menu, setMenu] = useState(false);
  const [opened, setOpened] = useState(false);
  const signInShown = width >= SIGN_IN_MIN;
  const tight = width < ROOMY_PHONE;
  const go = (href: Href) => {
    setMenu(false);
    router.push(href);
  };
  const openMenu = () => {
    setOpened(true);
    setMenu(true);
  };
  return (
    <View style={[styles.bar, styles.barNarrow, tight && styles.barTight]} role="banner">
      <Logo narrow tight={tight} markOnly={width < NAME_MIN} />
      <View style={styles.spacer} />
      <View style={[styles.actions, styles.actionsNarrow, tight && styles.actionsTight]}>
        {signInShown ? <SignIn narrow tight={tight} /> : null}
        <GetStarted narrow tight={tight} />
        <Pressable style={styles.menuBtn} accessibilityRole="button" accessibilityLabel="Menu" accessibilityState={{ expanded: menu }} hitSlop={6} onPress={openMenu}>
          <Icon name="menu" size={22} color={Brand.ink} />
        </Pressable>
      </View>
      {opened ? (
        <Suspense fallback={null}>
          <Sheet visible={menu} title="Menu" onClose={() => setMenu(false)}>
            {LINKS.map((l) => {
              const on = l === active;
              return (
                <Pressable key={l} style={[styles.menuRow, on && styles.menuRowOn]} accessibilityRole="link" accessibilityState={{ selected: on }} onPress={() => go(LINK_ROUTES[l])}>
                  <Text style={[styles.menuText, on && styles.menuTextOn]}>{l}</Text>
                  <Icon name="chevronRight" size={16} color={on ? Brand.blue : Maple.secondary} />
                </Pressable>
              );
            })}
            {signInShown ? null : (
              <Pressable style={styles.menuRow} accessibilityRole="button" onPress={() => go('/sign-in')}>
                <Text style={[styles.menuText, styles.menuTextOn]}>Sign in</Text>
                <Icon name="chevronRight" size={16} color={Brand.blue} />
              </Pressable>
            )}
          </Sheet>
        </Suspense>
      ) : null}
    </View>
  );
}

/**
 * The public site's one top bar, the homepage reference's: every public page draws it the same way, marking
 * its own section. Wide windows get the reference's bar scaled to the window, as the homepage is drawn.
 * In the phone apps someone signed in has the app's own bars around the page instead (SignedInSite).
 */
export function HomeNav({ active }: { active?: SiteSection }) {
  const { width } = useWindowDimensions();
  if (useContext(InSignedInSite)) return null;
  if (width < SITE_NAV_WIDE) return <NarrowBar active={active} width={width} />;
  return (
    <RefScale width={width}>
      <WideBar active={active} />
    </RefScale>
  );
}

const styles = StyleSheet.create({
  bar: {
    height: BAR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: WIDE_INSET.left,
    paddingRight: WIDE_INSET.right,
    backgroundColor: Brand.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Maple.border,
  },
  barNarrow: { height: 60, paddingLeft: NARROW_INSET, paddingRight: NARROW_INSET },
  barTight: { paddingLeft: TIGHT_INSET, paddingRight: TIGHT_INSET },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  leaf: { width: 43, height: 43 },
  leafNarrow: { width: 38, height: 38 },
  leafTight: { width: 32, height: 32 },
  links: { flex: 1, minWidth: 0, flexDirection: 'row', gap: 30, marginLeft: 83 },
  link: { height: BAR_HEIGHT, justifyContent: 'center', flexShrink: 0 },
  linkText: { fontSize: 12.5, color: Brand.ink },
  linkActive: { color: Brand.blue, fontWeight: '500' },
  underline: { position: 'absolute', left: 0, right: 0, bottom: 9, height: 2, backgroundColor: Brand.blue, borderRadius: 1 },
  spacer: { flex: 1 },
  actions: { flexDirection: 'row', alignItems: 'center' },
  // Tight enough that logo, Sign in and Get started fit a 320px phone with the 14px side padding.
  actionsNarrow: { gap: 6 },
  actionsTight: { gap: 4 },
  searchBtn: { marginRight: 28 },
  lang: { flexDirection: 'row', alignItems: 'center', gap: 7, marginRight: 23 },
  signIn: { width: 80, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 6, borderWidth: 1, borderColor: Maple.blueLine, marginRight: 12 },
  signInText: { fontSize: 12.5, fontWeight: '500', color: Brand.blue },
  start: { width: 104, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 6, backgroundColor: Brand.blue },
  startText: { fontSize: 12.5, fontWeight: '600', color: Brand.surface },
  btnNarrow: { width: 'auto', height: NARROW_CONTROL, paddingHorizontal: 10, marginRight: 0 },
  btnTight: { paddingHorizontal: 9 },
  textNarrow: { fontSize: 13.5 },
  // The phone reference's menu button: tinted, a little wider than the buttons are tall, and as tall as them.
  menuBtn: { width: 40, height: NARROW_CONTROL, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: Maple.blueLine, backgroundColor: Maple.blueSoft },
  menuRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, paddingHorizontal: 12, borderRadius: 8 },
  menuRowOn: { backgroundColor: Maple.blueSoft },
  menuText: { fontSize: 16, color: Brand.ink },
  menuTextOn: { color: Brand.blue, fontWeight: '600' },
});
