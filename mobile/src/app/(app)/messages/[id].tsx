import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MAIN_ID } from '@/components/shell/skip-target';
import { Button, EmptyState, useShell } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import { ConversationPane } from '@/features/messages/ConversationPane';
import { useMe } from '@/lib/auth/auth-context';
import { PAGE_GUTTER, PAGE_MAX_WIDTH } from '@/lib/layout';

/** One conversation on its own page: where a phone opens it from Messages, and where deep links land. */
export default function ConversationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const { inShell, wide } = useShell();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/messages'));
  const threadId = Number(id);
  const valid = Number.isInteger(threadId) && threadId > 0;

  return (
    <SafeAreaView
      style={styles.safe}
      edges={inShell ? (wide ? ['top', 'right'] : ['top', 'left', 'right']) : ['top', 'left', 'right', 'bottom']}>
      <View style={[styles.wrap, wide && styles.wrapWide]} role="main" nativeID={MAIN_ID}>
        <View style={[styles.card, wide && styles.cardWide]}>
          {valid ? (
            <ConversationPane threadId={threadId} meId={me.data?.id} meName={me.data?.full_name ?? ''} onBack={back} />
          ) : (
            <EmptyState
              icon="chat"
              title="This conversation can't be found"
              body="The link may be old. Your conversations are all in Messages."
              action={
                <Button label="Go to Messages" variant="secondary" compact onPress={() => router.replace('/messages')} />
              }
            />
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Maple.blueSoft },
  wrap: { flex: 1, width: '100%' },
  wrapWide: {
    maxWidth: PAGE_MAX_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: PAGE_GUTTER,
    paddingVertical: Space.lg,
  },
  card: { flex: 1, padding: Space.md, backgroundColor: Maple.surface },
  cardWide: {
    padding: Space.md,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
  },
});
