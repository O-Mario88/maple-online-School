/**
 * The library's compact navy hero: where the learner is (Digital Library / curriculum / class), a greeting set in the
 * covers' book serif, and the search, given the strongest emphasis on the page. A restrained line drawing of an open
 * book sits at the right on wide screens; no child illustration or promotional copy.
 */
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { G, Line, Path } from 'react-native-svg';

import { Icon } from '@/components/icon';
import { Maple, TypeScale } from '@/constants/maple';
import { CoverPalette } from '@/constants/palette';

import { COVER_SERIF } from '../cover/BookCover';

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
/** The search a learner can type, as the address carries it. */
export const MAX_QUERY = 80;

interface LibraryHeroProps {
  /** Where the learner is: "Digital Library", "Uganda CBC", "Senior 3". */
  crumbs: readonly string[];
  firstName?: string;
  query: string;
  onQuery: (q: string) => void;
  onSearch: () => void;
  wide: boolean;
}

/** An open book in fine gold lines, with the page's sweep of lines behind it. */
function BookArt() {
  return (
    <Svg width={300} height={170} viewBox="0 0 300 170" accessible={false}>
      <G stroke={Maple.onBlueLine} strokeWidth={0.8} fill="none">
        {range(14).map((i) => (
          <Path key={i} d={`M0 ${150 - i * 4} C90 ${170 - i * 9} 170 ${60 - i * 3} 300 ${20 + i * 6}`} />
        ))}
      </G>
      <G stroke={CoverPalette.accents[0]} strokeWidth={1.4} fill="none" strokeLinejoin="round">
        <Path d="M150 52 C125 36 95 34 70 42 L70 128 C95 120 125 122 150 138 C175 122 205 120 230 128 L230 42 C205 34 175 36 150 52 Z" />
        <Line x1={150} y1={52} x2={150} y2={138} />
        {range(6).map((i) => (
          <G key={i} strokeWidth={0.9}>
            <Path d={`M84 ${60 + i * 11} C104 ${55 + i * 11} 124 ${57 + i * 11} 140 ${64 + i * 11}`} />
            <Path d={`M160 ${64 + i * 11} C176 ${57 + i * 11} 196 ${55 + i * 11} 216 ${60 + i * 11}`} />
          </G>
        ))}
      </G>
    </Svg>
  );
}

export function LibraryHero({ crumbs, firstName, query, onQuery, onSearch, wide }: LibraryHeroProps) {
  const greeting = firstName ? `Find your next read, ${firstName}.` : 'Find your next read.';
  return (
    <View style={[styles.hero, wide ? styles.heroWide : styles.heroPhone]}>
      {wide ? (
        <View style={styles.art} pointerEvents="none">
          <BookArt />
        </View>
      ) : null}
      <Text style={styles.crumbs} numberOfLines={1}>
        {crumbs.map((c) => c.toUpperCase()).join('  /  ')}
      </Text>
      <Text style={[styles.title, !wide && styles.titlePhone]} role="heading" aria-level={1}>
        {greeting}
      </Text>
      <View style={[styles.search, wide && styles.searchWide]}>
        <Icon name="search" size={18} color={Maple.secondary} />
        <TextInput
          style={styles.input}
          value={query}
          onChangeText={(t) => onQuery(t.slice(0, MAX_QUERY))}
          onSubmitEditing={onSearch}
          placeholder="Search books, topics or authors"
          placeholderTextColor={Maple.secondary}
          returnKeyType="search"
          accessibilityLabel="Search the library"
        />
        {query ? (
          <Pressable onPress={() => onQuery('')} accessibilityRole="button" accessibilityLabel="Clear the search" hitSlop={8} style={styles.clear}>
            <Icon name="close" size={16} color={Maple.secondary} />
          </Pressable>
        ) : null}
        <Pressable onPress={onSearch} style={({ hovered }: { hovered?: boolean }) => [styles.button, hovered && styles.buttonHover]} accessibilityRole="button" accessibilityLabel="Search">
          {wide ? <Text style={styles.buttonText}>Search</Text> : <Icon name="search" size={18} color={Maple.white} />}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { overflow: 'hidden', borderRadius: 16, backgroundColor: Maple.navyDeep },
  heroWide: { minHeight: 172, justifyContent: 'center', paddingHorizontal: 28, paddingVertical: 24 },
  heroPhone: { paddingHorizontal: 18, paddingVertical: 20 },
  art: { position: 'absolute', right: 8, top: 0, bottom: 0, justifyContent: 'center' },
  crumbs: { ...TypeScale.meta, fontSize: 11.5, fontWeight: '700', letterSpacing: 1.6, color: Maple.onBlueMuted },
  title: { marginTop: 8, fontFamily: COVER_SERIF, fontSize: 30, lineHeight: 38, fontWeight: '700', color: Maple.white, letterSpacing: -0.3 },
  titlePhone: { fontSize: 24, lineHeight: 30 },
  search: { height: 50, flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16, paddingLeft: 14, paddingRight: 5, borderRadius: 10, backgroundColor: Maple.surface },
  searchWide: { maxWidth: 760 },
  input: { ...TypeScale.body, flex: 1, height: 48, paddingVertical: 0, color: Maple.navy },
  clear: { padding: 4 },
  button: { height: 40, minWidth: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, borderRadius: 8, backgroundColor: Maple.navy },
  buttonHover: { backgroundColor: Maple.blueHover },
  buttonText: { ...TypeScale.button, color: Maple.white },
});
