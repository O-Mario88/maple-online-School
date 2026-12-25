import { type Href, router } from 'expo-router';
import { StyleSheet } from 'react-native';

import { Maple, Radii } from '@/constants/maple';

/** What the top of the pricing page and the details under it draw alike. */
const NAVY = Maple.navyDeep;
const BODY = Maple.body;
const BLUE = Maple.blue;
const WHITE = Maple.surface;

export const startSchool = () => router.push('/admin/onboarding' as Href);

export const shared = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  small: { fontSize: 12.5, lineHeight: 17, color: BODY },
  ctas: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  ctaPrimary: { height: 42, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 22, borderRadius: Radii.control, backgroundColor: BLUE },
  ctaPrimaryText: { fontSize: 14.5, fontWeight: '600', color: WHITE },
  ctaGhost: { height: 42, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, borderRadius: Radii.control, borderWidth: 1.5, borderColor: Maple.blueLine, backgroundColor: WHITE },
  ctaGhostText: { fontSize: 14.5, fontWeight: '600', color: NAVY },
  feature: { flexDirection: 'row', alignItems: 'center', gap: 7 },
});
