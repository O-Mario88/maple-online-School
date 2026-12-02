import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { type LayoutChangeEvent, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';

import { Icon } from '@/components/icon';
import { LanguageMenu } from '@/components/shell/LanguageMenu';
import { Sheet } from '@/components/ui/Sheet';
import { useStartFree } from '@/lib/auth/auth-context';
import { isServed } from '@/lib/served';

import { fitLinks } from './nav-fit';
import { MoreLabel, NavMore } from './NavMore';
import { Brand } from './palette';
import { Maple, Space } from '@/constants/maple';
import { MapleLogo } from '@/components/brand/MapleLogo';

/** The homepage reference's top bar links, in its order. */
const LINKS = ['Home', 'Subjects', 'Live Classes', 'Curriculums', 'For Schools', 'For Teachers', 'Pricing', 'About'] as const;
/** The Explore reference's top bar links, in its order. */
export const EXPLORE_LINKS = ['Home', 'Explore', 'Live Classes', 'Curriculums', 'For Schools', 'For Teachers', 'Pricing'] as const;
/** The past paper reference's links: Past Papers joins the bar. */
export const PAPER_LINKS = ['Home', 'Explore', 'Live Classes', 'Past Papers', 'Curriculums', 'For Schools', 'For Teachers', 'Pricing'] as const;
/** Pages that are not in the bar still say which section they belong to. */
type NavLink = (typeof LINKS)[number] | (typeof EXPLORE_LINKS)[number] | 'Past Papers' | 'Shorts';

/**
 * The links' spacing in each version of the bar (the references' pixels): the gap between links and the space
 * after the logo. The bar shows the links that fit at this spacing and puts the rest under More.
 */
const SPACING = {
  standard: { gap: 31, margin: 87 },
  tall: { gap: 39, margin: 120 },
  search: { gap: 28, margin: 40 },
  dense: { gap: 22, margin: 30 },
  compact: { gap: 24, margin: 40 },
} as const;
/** Below this width the references' wide margins don't leave room for the links, so the bar tightens. */
const ROOMY = 1280;
/** Room kept between the last link (or More) and the buttons. */
const BREATHING = 24;
/** Below this width Sign in moves into the menu, so logo, Get started and the menu fit a 320px phone. */
const SIGN_IN_MIN = 400;
/** Below this width the logo shows its mark alone, so Get started and the menu fit a 320px phone. */
const NAME_MIN = 360;
const LINK_ROUTES: Readonly<Record<NavLink, Href>> = {
  Home: '/welcome',
  Subjects: '/explore',
  Explore: '/explore',
  'Live Classes': { pathname: '/explore', params: { kind: 'live' } },
  'Past Papers': { pathname: '/explore', params: { kind: 'paper' } },
  Shorts: '/shorts',
  Curriculums: '/curriculums',
  'For Schools': '/schools',
  'For Teachers': '/teachers',
  Pricing: '/pricing',
  About: '/about',
};
/** Every section of the public site with where it goes: the phone menu lists these. */
export const PUBLIC_MENU: readonly { label: NavLink; href: Href }[] = (['Home', 'Explore', 'Live Classes', 'Past Papers', 'Shorts', 'Curriculums', 'For Schools', 'For Teachers', 'Pricing', 'About'] as const)
  .map((label) => ({ label, href: LINK_ROUTES[label] }))
  .filter((x) => isServed(x.href));
/** Where the logo goes: the homepage, or the start page while a real build has no homepage. */
const HOME: Href = isServed('/welcome') ? '/welcome' : '/';
/** The catalogue search needs the Explore page. */
const SEARCH = isServed('/explore');
/** Where a breadcrumb goes: a section of the site by name, otherwise a catalogue search for its first word. */
export function crumbHref(label: string): Href {
  const section = (LINK_ROUTES as Readonly<Record<string, Href>>)[label];
  return section ?? { pathname: '/explore', params: { q: label.split(' ')[0] } };
}

interface HomeNavProps {
  wide: boolean;
  active?: NavLink;
  links?: readonly NavLink[];
  /** The Explore reference's taller bar (80px, larger buttons). */
  tall?: boolean;
  /** Show a search box (with this placeholder) instead of the search icon, as the live class reference does. */
  searchPlaceholder?: string;
}

/**
 * The public site's top bar: logo, section links on wide screens, and sign-in.
 * Sizes are the reference designs' pixels at 1536px wide.
 */
export function HomeNav({ wide, active = 'Home', links: own, tall = false, searchPlaceholder }: HomeNavProps) {
  const { width } = useWindowDimensions();
  // Visitors start free, without an account; they sign up later, once they trust Maple.
  const startFree = useStartFree();
  // Only sections a real build serves (T-06).
  const all = (own ?? LINKS).filter((l) => isServed(LINK_ROUTES[l]));
  const t = tall && wide;
  // Eight links and a search box need the tighter spacing the past paper reference uses.
  const dense = t && !!searchPlaceholder && all.length > 7;
  const compact = wide && width < ROOMY;
  const spacing = compact ? SPACING.compact : dense ? SPACING.dense : t && searchPlaceholder ? SPACING.search : t ? SPACING.tall : SPACING.standard;
  const linkText = [styles.linkText, t && styles.linkTextTall, t && searchPlaceholder ? styles.linkTextSearch : null, dense && styles.linkTextDense];
  // The bar measures its free room and each link, and shows the links that fit; the rest go under More.
  const [room, setRoom] = useState<number | null>(null);
  const [sizes, setSizes] = useState<Readonly<Record<string, number>>>({});
  const measure = (key: string) => (e: LayoutChangeEvent) => {
    const w = Math.ceil(e.nativeEvent.layout.width);
    setSizes((prev) => (prev[key] === w ? prev : { ...prev, [key]: w }));
  };
  const onRoom = (e: LayoutChangeEvent) => setRoom(Math.floor(e.nativeEvent.layout.width) - spacing.margin - BREATHING);
  const shown = fitLinks(all.map((l) => sizes[l]), room, spacing.gap, sizes.More ?? 0);
  const links = all.slice(0, shown);
  const more = all.slice(shown).map((label) => ({ label, href: LINK_ROUTES[label] }));
  // Tablets and phones don't fit the links, so they open them from a menu instead.
  const [menu, setMenu] = useState(false);
  const signInShown = wide || width >= SIGN_IN_MIN;
  const go = (href: Href) => {
    setMenu(false);
    router.push(href);
  };
  return (
    <View style={[styles.bar, t && styles.barTall, compact && styles.barCompact, !wide && styles.barNarrow]} role="banner">
      <Pressable style={[styles.brand, t && styles.brandTall]} accessibilityRole="link" accessibilityLabel="Maple Online School Learning Without Borders, home" onPress={() => router.push(HOME)}>
        <MapleLogo markStyle={[styles.leaf, t && styles.leafTall, !wide && styles.leafNarrow]} markOnly={!wide && width < NAME_MIN} />
      </Pressable>
      {wide ? (
        <View style={styles.middle} onLayout={onRoom}>
          <View style={styles.measure} pointerEvents="none" aria-hidden>
            {all.map((l) => (
              <View key={l} style={styles.measureItem} onLayout={measure(l)}>
                <Text style={linkText} numberOfLines={1}>
                  {l}
                </Text>
              </View>
            ))}
            <View style={styles.measureItem} onLayout={measure('More')}>
              <MoreLabel textStyle={linkText} />
            </View>
          </View>
          <View style={[styles.links, { gap: spacing.gap, marginLeft: spacing.margin }]} accessibilityRole="menubar">
            {links.map((l) => {
              const route = LINK_ROUTES[l];
              const on = l === active;
              return (
                <Pressable key={l} accessibilityRole="link" style={[styles.link, t && styles.linkTall]} onPress={() => router.push(route)}>
                  <Text style={[linkText, on && styles.linkActive]} numberOfLines={1}>
                    {l}
                  </Text>
                  {on ? <View style={[styles.underline, t && styles.underlineTall]} /> : null}
                </Pressable>
              );
            })}
            {more.length > 0 ? <NavMore links={more} active={active} style={[styles.link, t && styles.linkTall]} textStyle={linkText} activeTextStyle={styles.linkActive} /> : null}
          </View>
        </View>
      ) : (
        <View style={styles.spacer} />
      )}
      <View style={[styles.actions, !wide && styles.actionsNarrow]}>
        {wide ? (
          <>
            {!SEARCH ? null : searchPlaceholder ? (
              <View style={[styles.searchBox, dense && styles.searchBoxDense]}>
                <Icon name="search" size={17} color={Brand.body} />
                <TextInput
                  style={styles.searchInput}
                  placeholder={searchPlaceholder}
                  placeholderTextColor={Maple.faint}
                  accessibilityLabel="Search"
                  returnKeyType="search"
                  onSubmitEditing={(e) => router.push({ pathname: '/explore', params: { q: e.nativeEvent.text } })}
                />
              </View>
            ) : (
              <Pressable accessibilityRole="button" accessibilityLabel="Search" hitSlop={8} style={[styles.searchBtn, t && styles.searchBtnTall]} onPress={() => router.push('/explore')}>
                <Icon name="search" size={t ? 21 : 19} color={Brand.ink} />
              </Pressable>
            )}
            <LanguageMenu style={[styles.lang, t && styles.langTall]}>
              <Icon name="globe" size={t ? 18 : 17} color={Brand.ink} />
              {compact ? null : <Text style={[styles.linkText, t && styles.linkTextTall]}>English</Text>}
              <Icon name="chevronDown" size={13} color={Brand.ink} />
            </LanguageMenu>
          </>
        ) : null}
        {signInShown ? (
          <Pressable style={[styles.signIn, t && styles.signInTall, !wide && styles.btnNarrow]} accessibilityRole="button" onPress={() => router.push('/sign-in')}>
            <Text style={[styles.signInText, t && styles.btnTextTall]}>Sign in</Text>
          </Pressable>
        ) : null}
        <Pressable style={[styles.start, t && styles.startTall, !wide && styles.btnNarrow]} accessibilityRole="button" onPress={() => (startFree ? startFree() : router.push('/sign-up'))}>
          <Text style={[styles.startText, t && styles.btnTextTall]}>Get started</Text>
        </Pressable>
        {wide ? null : (
          <Pressable style={styles.menuBtn} accessibilityRole="button" accessibilityLabel="Menu" accessibilityState={{ expanded: menu }} hitSlop={6} onPress={() => setMenu(true)}>
            <Icon name="menu" size={22} color={Brand.ink} />
          </Pressable>
        )}
      </View>
      {wide ? null : (
        <Sheet visible={menu} title="Menu" onClose={() => setMenu(false)}>
          {PUBLIC_MENU.map((m) => {
            const on = m.label === active;
            return (
              <Pressable key={m.label} style={[styles.menuRow, on && styles.menuRowOn]} accessibilityRole="link" accessibilityState={{ selected: on }} onPress={() => go(m.href)}>
                <Text style={[styles.menuText, on && styles.menuTextOn]}>{m.label}</Text>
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
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    height: 57,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 72,
    paddingRight: 70,
    backgroundColor: Brand.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Maple.blueSelected,
  },
  barTall: { height: 80, paddingLeft: 47, paddingRight: 45, borderBottomWidth: 1 },
  barCompact: { paddingLeft: Space.xxl, paddingRight: Space.xxl },
  barNarrow: { height: 60, paddingLeft: 14, paddingRight: 14 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  brandTall: { gap: 10 },
  leaf: { width: 46, height: 46 },
  leafTall: { width: 49, height: 49 },
  leafNarrow: { width: 38, height: 38 },
  name: { fontSize: 21, lineHeight: 24, fontWeight: '700', color: Brand.ink, letterSpacing: -0.3 },
  nameTall: { fontSize: 25, lineHeight: 28 },
  nameNarrow: { fontSize: 19, lineHeight: 22 },
  tag: { fontSize: 9.5, color: Brand.ink },
  tagTall: { fontSize: 11 },
  // The links and More share the room between the logo and the buttons; until they are measured, they clip.
  middle: { flex: 1, minWidth: 0, flexDirection: 'row', overflow: 'hidden' },
  // Zero-sized and clipped, so the measured links add no scrollable overflow to the bar.
  measure: { position: 'absolute', left: 0, top: 0, width: 0, height: 0, overflow: 'hidden', flexDirection: 'row', opacity: 0 },
  measureItem: { flexShrink: 0 },
  links: { flexDirection: 'row', flexShrink: 1, minWidth: 0 },
  // With the search box the live class reference uses smaller, closer links.
  linkTextSearch: { fontSize: 13 },
  linkTextDense: { fontSize: 12 },
  searchBoxDense: { width: 240 },
  link: { height: 57, justifyContent: 'center', flexShrink: 0 },
  linkTall: { height: 80 },
  linkText: { fontSize: 13.5, color: Brand.ink },
  linkTextTall: { fontSize: 14.5 },
  linkActive: { color: Brand.blue, fontWeight: '500' },
  underline: { position: 'absolute', left: 0, right: 0, bottom: 10, height: 2, backgroundColor: Brand.blue, borderRadius: 1 },
  underlineTall: { bottom: 16, height: 2.5 },
  spacer: { flex: 1 },
  actions: { flexDirection: 'row', alignItems: 'center' },
  // Tight enough that logo, Sign in and Get started fit a 320px phone with the 14px side padding.
  actionsNarrow: { gap: 6 },
  searchBtn: { marginRight: 28 },
  searchBtnTall: { marginRight: 33 },
  searchBox: { width: 285, height: 37, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, marginRight: 24, borderRadius: 9, borderWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Maple.blueSoft },
  searchInput: { flex: 1, height: 35, paddingVertical: 0, fontSize: 13, color: Brand.ink },
  lang: { flexDirection: 'row', alignItems: 'center', gap: 7, marginRight: 23 },
  langTall: { marginRight: 14 },
  signIn: { width: 86, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 6, borderWidth: 1, borderColor: Maple.blueLine, marginRight: 11 },
  signInTall: { height: 46, borderRadius: 8 },
  signInText: { fontSize: 13.5, fontWeight: '500', color: Brand.blue },
  start: { width: 110, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 6, backgroundColor: Brand.blue },
  startTall: { width: 120, height: 46, borderRadius: 8 },
  startText: { fontSize: 13.5, fontWeight: '600', color: Brand.surface },
  btnTextTall: { fontSize: 14.5 },
  btnNarrow: { width: 'auto', height: 36, paddingHorizontal: 10, marginRight: 0 },
  menuBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: Maple.blueLine },
  menuRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, paddingHorizontal: 12, borderRadius: 8 },
  menuRowOn: { backgroundColor: Maple.blueSoft },
  menuText: { fontSize: 16, color: Brand.ink },
  menuTextOn: { color: Brand.blue, fontWeight: '600' },
});
