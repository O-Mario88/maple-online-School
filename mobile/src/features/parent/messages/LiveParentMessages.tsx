import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { CANVAS } from '@/features/portal/tokens';
import { API_URL } from '@/lib/api/client';
import { toast } from '@/lib/toast';

import {
  useBookParentMeeting,
  useDeleteParentMeeting,
  useMarkParentThreadRead,
  useParentMessages,
  useSendParentMessage,
  useUpdateParentMeeting,
} from './messages-api';
import { adaptParentMessages, type ParentMessagesLive } from './messages-data';
import type { MessageTab } from './MessagesParts';
import { MessagesDesk, MessagesPhone } from './MessagesViews';

export function LiveParentMessages({ tab }: { tab?: MessageTab }) {
  const { wide } = useShell();
  const query = useParentMessages();
  const sendMsg = useSendParentMessage();
  const markRead = useMarkParentThreadRead();
  const bookMtg = useBookParentMeeting();
  const updateMtg = useUpdateParentMeeting();
  const deleteMtg = useDeleteParentMeeting();

  const viewData = useMemo(() => (query.data ? adaptParentMessages(query.data, API_URL) : null), [query.data]);

  if (query.isPending && !viewData) {
    return (
      <View style={styles.stateWrap}>
        <Loading label="Loading family messages" />
      </View>
    );
  }

  if (query.isError || !query.data || !viewData) {
    return (
      <View style={styles.stateWrap}>
        <ErrorText message={query.error?.message ?? 'Could not load family messages.'} />
        <Button label="Try again" onPress={() => void query.refetch()} />
      </View>
    );
  }

  const live: ParentMessagesLive = {
    onSendMessage: (threadId, text, file) => {
      sendMsg.mutate(
        { threadId, text, file },
        {
          onError: (e) => toast(e.message),
        },
      );
    },
    onMarkRead: (threadId) => {
      markRead.mutate(threadId);
    },
    onBookMeeting: (input) => {
      bookMtg.mutate(input, {
        onSuccess: (m) => toast(`Asked ${m.teacher} for a meeting on ${m.when}. They answer in your messages.`),
        onError: (e) => toast(e.message),
      });
    },
    onRescheduleMeeting: (id, when) => {
      updateMtg.mutate(
        { id, patch: { when, status: 'Rescheduled' } },
        {
          onSuccess: (m) => toast(`Rescheduled meeting with ${m.teacher} to ${m.when}.`),
          onError: (e) => toast(e.message),
        },
      );
    },
    onCancelMeeting: (id) => {
      deleteMtg.mutate(id, {
        onSuccess: () => toast('Meeting cancelled.'),
        onError: (e) => toast(e.message),
      });
    },
  };

  return wide ? <MessagesDesk p={viewData} live={live} tab={tab} /> : <MessagesPhone p={viewData} live={live} tab={tab} />;
}

const styles = StyleSheet.create({
  stateWrap: { flex: 1, backgroundColor: CANVAS, padding: 32, alignItems: 'center', justifyContent: 'center', gap: 14 },
});
