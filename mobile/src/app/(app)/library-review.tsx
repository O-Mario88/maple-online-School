import { type ComponentRef, useRef } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { ScrollHost } from '@/components/shell/bring-into-view';
import { useShell } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { LibraryStaff } from '@/features/learner/library/LibraryStaff';
import { useMe } from '@/lib/auth/auth-context';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { libraryChoices } from '@/lib/library/library';
import { isStaff } from '@/lib/roles';

/**
 * Library review: the staff tools for the one Library (the academic review queue, adding and revising
 * items, and setting a class's reading). The Library page itself is the design everyone sees; the School
 * and Command curriculum cards and the teacher's More menu open this page.
 */
export default function LibraryReviewScreen() {
  const { wide } = useShell();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const me = useMe();
  const role = me.data?.role;
  const staff = me.data ? isStaff(me.data.memberships) || role === 'teacher' || role === 'admin' : false;
  return (
    <ScrollView ref={scroll} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={styles.bg} contentContainerStyle={[styles.page, wide && styles.pageWide]}>
      <View style={styles.head}>
        <Text style={styles.h1} {...PAGE_TITLE}>
          Library review
        </Text>
        <Text style={styles.body}>Review what waits for you, add and revise library items, and set reading for a class.</Text>
      </View>
      {staff && me.data ? (
        <ScrollHost.Provider value={scroll}>
          <LibraryStaff choices={libraryChoices(me.data.memberships)} />
        </ScrollHost.Provider>
      ) : me.data ? (
        <Text style={styles.body}>Library review is for teachers and school staff.</Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  bg: { flex: 1, backgroundColor: Maple.blueSoft },
  page: { gap: 22, padding: 16, paddingBottom: 110 },
  pageWide: { width: '100%', maxWidth: 1160, alignSelf: 'center', padding: 24 },
  head: { gap: 8 },
  h1: { fontSize: 28, fontWeight: '800', color: Maple.navy, letterSpacing: -0.6 },
  body: { fontSize: 14, lineHeight: 21, color: Maple.body },
});
