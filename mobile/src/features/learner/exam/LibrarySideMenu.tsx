/**
 * The Library's side menu beside Past Papers on a desktop, as the past papers design draws it: a navy
 * panel with the Library's kinds of resource, Past Papers lit. Only entries Maple has something behind
 * are drawn: Mark Schemes and Revision Notes have no page of their own, and Downloaded (Offline) and Go
 * Premium wait for Premium's offline learning.
 */
import { router, type Href } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import type { IconName } from '@/lib/icons';

/** The menu's width in the design (290 of 2000 at 1536 wide). */
const SIDE_MENU_WIDTH = 224;
const ENTRY_HEIGHT = 44;

interface Entry {
  label: string;
  icon: IconName;
  /** Where it opens; none for the page that is open. */
  href?: Href;
}

const ENTRIES: readonly Entry[] = [
  { label: 'All Resources', icon: 'grid', href: '/learn/library' },
  { label: 'Textbooks & eBooks', icon: 'book', href: { pathname: '/learn/library', params: { type: 'E-books' } } },
  { label: 'Past Papers', icon: 'doc' },
  { label: 'Practice & Quizzes', icon: 'target', href: '/learn/paper' },
];

function EntryBody({ e, here }: { e: Entry; here: boolean }) {
  return (
    <>
      <Icon name={e.icon} size={IconSize.standard} color={here ? Maple.white : Maple.onBlueMuted} />
      <Text style={[styles.label, here && styles.labelHere]}>{e.label}</Text>
    </>
  );
}

export function LibrarySideMenu() {
  return (
    <View style={styles.menu} accessibilityRole="navigation" accessibilityLabel="Library resources">
      <View style={styles.head}>
        <Icon name="library" size={IconSize.section} color={Maple.white} />
        <Text style={styles.headText}>Library</Text>
      </View>
      {ENTRIES.map((e) => {
        const href = e.href;
        if (!href)
          return (
            <View key={e.label} style={[styles.entry, styles.entryHere]} accessibilityState={{ selected: true }}>
              <EntryBody e={e} here />
            </View>
          );
        return (
          <Tap key={e.label} onPress={() => router.push(href)} role="link" label={e.label} style={styles.entry} hoverStyle={styles.entryHover}>
            <EntryBody e={e} here={false} />
          </Tap>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  menu: { width: SIDE_MENU_WIDTH, alignSelf: 'stretch', gap: Space.xxs, paddingHorizontal: Space.sm, paddingTop: Space.xl, paddingBottom: Space.xl, backgroundColor: Maple.navyDeep },
  head: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingHorizontal: Space.sm, paddingBottom: Space.md },
  headText: { ...TypeScale.sectionTitle, color: Maple.white },
  entry: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: ENTRY_HEIGHT, paddingHorizontal: Space.sm, borderRadius: Radii.control },
  entryHover: { backgroundColor: Maple.onBlueTint },
  entryHere: { backgroundColor: Maple.blue },
  label: { ...TypeScale.nav, color: Maple.onBlueMuted },
  labelHere: { color: Maple.white, fontWeight: '600' },
});
