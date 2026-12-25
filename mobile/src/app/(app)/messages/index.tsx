import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { MessagesPage } from '@/features/messages/MessagesPage';
import { LiveParentMessages } from '@/features/parent/messages/LiveParentMessages';
import { messageTabFrom } from '@/features/parent/messages/MessagesParts';
import { MessagesDesk, MessagesPhone } from '@/features/parent/messages/MessagesViews';
import { mockData } from '@/lib/mock';
import { usePortal } from '@/lib/portal-context';

/** Conversations between the school and families (inventory screen 57); parents see the Messaging & Meeting Booker design. */
export default function MessagesScreen() {
  const mock = useMemo(() => mockData(), []);
  const { portal } = usePortal();
  const { wide } = useShell();
  // My Teachers opens the Teachers tab (/messages?tab=teachers).
  const tab = messageTabFrom(useLocalSearchParams<{ tab?: string }>().tab);
  if (portal === 'parent') {
    if (!mock) return <LiveParentMessages tab={tab} />;
    const p = mock.portal.parent;
    return wide ? <MessagesDesk p={p} tab={tab} /> : <MessagesPhone p={p} tab={tab} />;
  }
  return <MessagesPage />;
}
