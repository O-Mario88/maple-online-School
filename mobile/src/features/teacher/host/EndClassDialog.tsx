/** The question before a class ends, in its own box: a screen reader is told it is one, and Escape or Back keeps teaching. */
import { useRouter } from 'expo-router';
import type { StyleProp, ViewStyle } from 'react-native';
import { Pressable, Text, View } from 'react-native';

import { Modal } from '@/components/ui/Modal';
import { toast } from '@/lib/toast';

import { hostEndBody, type HostLive, type HostPage } from './host-frame';
import { d } from './HostViews.styles';

interface Props {
  readonly h: HostPage;
  readonly live?: HostLive;
  readonly card?: StyleProp<ViewStyle>;
  readonly onClose: () => void;
}

export function EndClassDialog({ h, live, card, onClose }: Props) {
  const router = useRouter();
  const leave = () => router.push('/teach/calendar' as never);
  const end = () => {
    onClose();
    if (live) {
      void live.endClass().then((ended) => ended && leave());
      return;
    }
    toast('Class ended. The recording and transcript are in Class Materials.');
    leave();
  };
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <View style={d.confirmScrim}>
        <View style={[d.confirmCard, card]} role="dialog" aria-label="End the class for everyone?" accessibilityViewIsModal>
          <Text style={d.confirmTitle}>End the class for everyone?</Text>
          <Text style={d.confirmBody}>{hostEndBody(h, live)}</Text>
          <View style={d.confirmRow}>
            <Pressable style={d.confirmKeep} onPress={onClose} accessibilityRole="button">
              <Text style={d.confirmKeepText}>Keep teaching</Text>
            </Pressable>
            <Pressable style={d.confirmEnd} onPress={end} accessibilityRole="button">
              <Text style={d.confirmEndText}>End for everyone</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
