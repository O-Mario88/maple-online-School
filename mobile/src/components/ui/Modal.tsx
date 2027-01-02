/** React Native's pop-up, hidden while another page is in front of its own: a page left open underneath kept its pop-up on top. */
import { Modal as NativeModal, type ModalProps } from 'react-native';

import { useInFront } from '@/lib/media/front';

export function Modal({ visible = true, ...props }: ModalProps) {
  const inFront = useInFront();
  return <NativeModal {...props} visible={visible && inFront} />;
}
