import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';

import { Brand } from '../palette';
import type { PaperLink } from './paper';
import { Maple } from '@/constants/maple';

const NAVY = Maple.navy;
const NAVY_ON = Maple.blueHover;

interface Props {
  boards: readonly PaperLink[];
  subjects: readonly PaperLink[];
}

function Item({ link, icon }: { link: PaperLink; icon: 'school' | 'book' }) {
  const glyph = icon === 'book' && link.active ? 'chart' : icon;
  const body = (
    <>
      <Icon name={glyph} size={18} color={Brand.surface} />
      <Text style={styles.label}>{link.label}</Text>
    </>
  );
  const { href } = link;
  if (!href) {
    return (
      <View style={[styles.item, link.active && styles.itemOn]} accessibilityState={{ selected: link.active }}>
        {body}
      </View>
    );
  }
  return (
    <Pressable style={[styles.item, link.active && styles.itemOn]} onPress={() => router.push(href)} accessibilityRole="link" accessibilityState={{ selected: link.active }}>
      {body}
    </Pressable>
  );
}

/** The dark left sidebar: exam boards, then subjects. */
export function PaperSidebar({ boards, subjects }: Props) {
  return (
    <ScrollView style={styles.side} contentContainerStyle={styles.inner}>
      <Text style={styles.heading}>Past Papers</Text>
      <Pressable style={styles.item} onPress={() => router.push({ pathname: '/explore', params: { kind: 'paper' } })} accessibilityRole="link">
        <Icon name="grid" size={18} color={Brand.surface} />
        <Text style={styles.label}>Overview</Text>
      </Pressable>
      {boards.map((b) => (
        <Item key={b.label} link={b} icon="school" />
      ))}
      <Text style={[styles.heading, styles.subjectsHeading]}>Subjects</Text>
      {subjects.map((s) => (
        <Item key={s.label} link={s} icon="book" />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // The reference's sidebar is 162px wide at its 1252px page width.
  side: { width: 162, flexGrow: 0, backgroundColor: NAVY },
  inner: { paddingVertical: 10, paddingHorizontal: 7, gap: 2 },
  heading: { fontSize: 14, fontWeight: '800', color: Brand.surface, paddingHorizontal: 10, paddingVertical: 10 },
  subjectsHeading: { marginTop: 10, fontSize: 12 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 32, paddingHorizontal: 9, borderRadius: 7 },
  itemOn: { backgroundColor: NAVY_ON },
  label: { flex: 1, fontSize: 10, color: Brand.surface },
});
