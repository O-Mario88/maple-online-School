/** What Discover Exam Centres and Compare Schools (Edwin's School Connect mockups 03 and 05) share: the page's frame and its way back. */
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { Maple, Space, TypeScale } from '@/constants/maple';
import { L, LightFrame } from '@/features/learner/frame/LightFrame';

export function Frame({ phone, children }: { phone?: boolean; children: ReactNode }) {
  if (!phone)
    return (
      <LightFrame>
        <View style={s.page}>{children}</View>
      </LightFrame>
    );
  return (
    <ScrollView automaticallyAdjustKeyboardInsets style={s.root} contentContainerStyle={[s.page, s.phone]}>
      {children}
    </ScrollView>
  );
}

const Then = () => <Icon name="chevronRight" size={14} color={L.muted} />;

/** Home, Exam Centres (the discovery page when there is one to go back to), and the page itself. */
export function Crumbs({ live, here }: { live?: { onHome?: () => void; onExams?: () => void; onDiscover?: () => void }; here: string }) {
  return (
    <View style={s.crumbs}>
      <Tap label="Home" onPress={() => live?.onHome?.()} hoverStyle={s.hover}>
        <Icon name="home" size={18} color={L.ink} />
      </Tap>
      <Then />
      <Tap label={live?.onDiscover ? 'Discover exam centres' : 'National exam registration'} onPress={() => (live?.onDiscover ?? live?.onExams)?.()} hoverStyle={s.hover}>
        <Text style={s.small}>Exam Centres</Text>
      </Tap>
      <Then />
      <Text style={s.small}>{here}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: L.canvas },
  phone: { padding: Space.md },
  page: { gap: Space.md, marginBottom: Space.lg },
  crumbs: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, marginBottom: Space.xs },
  small: { ...TypeScale.bodySecondary, color: L.navy },
  hover: { backgroundColor: Maple.blueSelected },
});
