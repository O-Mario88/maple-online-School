/** The frame the school's examination pages share: the school's own menu, the way back, and the page's heading. */
import { type Href, router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { Maple, Space, TypeScale } from '@/constants/maple';
import { AdminDesk, type AdminMe, AdminPhone, PageHead } from '@/features/school/kit/AdminKit';

interface FrameProps {
  me: AdminMe;
  phone?: boolean;
  /** The page's own name, last on the way back. */
  here: string;
  /** The heading, when it says more than the page's name. */
  title?: string;
  subtitle: string;
  children: ReactNode;
}

export function ExamFrame({ me, phone, here, title = here, subtitle, children }: FrameProps) {
  if (phone)
    return (
      <AdminPhone me={me}>
        <PageHead title={title} subtitle={subtitle} phone />
        {children}
      </AdminPhone>
    );
  return (
    <AdminDesk me={me} search="Search students, staff or pages..." active="Admissions">
      <View style={s.page}>
        <View style={s.crumbs}>
          <Tap label="Home" onPress={() => router.push('/' as Href)} style={s.crumb} hoverStyle={s.hover}>
            <Icon name="home" size={18} color={Maple.navy} />
            <Text style={s.small}>School administration</Text>
          </Tap>
          <Icon name="chevronRight" size={14} color={Maple.muted} />
          <Text style={s.here}>{here}</Text>
        </View>
        <PageHead title={title} subtitle={subtitle} />
        {children}
      </View>
    </AdminDesk>
  );
}

const s = StyleSheet.create({
  page: { gap: Space.md },
  crumbs: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  crumb: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 32 },
  hover: { backgroundColor: Maple.blueSoft },
  small: { ...TypeScale.bodySecondary, color: Maple.body },
  here: { ...TypeScale.button, color: Maple.navy },
});
