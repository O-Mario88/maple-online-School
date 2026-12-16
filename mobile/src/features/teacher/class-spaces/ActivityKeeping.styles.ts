import { StyleSheet } from 'react-native';

import { Maple, TypeScale } from '@/constants/maple';

/** The co-curricular keeping sheet's look, shared by its parts; it matches Admin › Academics' programme sheet. */
export const keepStyles = StyleSheet.create({
  body: { ...TypeScale.meta, color: Maple.body },
  faint: { ...TypeScale.meta, color: Maple.faint },
  part: { gap: 10 },
  note: { gap: 6, padding: 12, borderRadius: 10, backgroundColor: Maple.blueSoft },
  noteTitle: { ...TypeScale.button, fontWeight: '700', color: Maple.navy },
  row: { gap: 6, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Maple.blueLine },
  rowHead: { flexDirection: 'row', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 },
  flex: { flex: 1, minWidth: 180, gap: 2 },
  name: { ...TypeScale.button, fontWeight: '700', color: Maple.navy },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
