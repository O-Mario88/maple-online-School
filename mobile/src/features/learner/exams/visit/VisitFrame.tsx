/** The frame of the visit's two pages: the light learner frame, or stacked on a phone. */
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { Space } from '@/constants/maple';
import { L, LightFrame } from '@/features/learner/frame/LightFrame';

export function VisitFrame({ phone, children }: { phone?: boolean; children: ReactNode }) {
  if (!phone) return <LightFrame>{children}</LightFrame>;
  return (
    <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={s.root} contentContainerStyle={s.phone}>
      {children}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: L.canvas },
  phone: { padding: Space.md },
});
