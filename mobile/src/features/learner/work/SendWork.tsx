import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Space } from '@/constants/maple';

import type { Workspace } from './useWorkspace';
import { card } from './work-style';
import { WorkButton } from './WorkButton';

function askText(left: number): string {
  if (left <= 1) return 'Send this to your teacher? You can’t change it afterwards.';
  return `Send this to your teacher? You can hand in again ${left === 2 ? 'once' : `${left - 1} times`} before it is marked.`;
}

/** Handing the work in, asked once more before it goes. `onSent` hears that it went. */
export function SendWork({ s, onSent }: { s: Workspace; onSent?: () => void }) {
  const [sure, setSure] = useState(false);
  const send = async () => {
    const sent = await s.submit();
    setSure(false);
    if (sent) onSent?.();
  };
  if (!sure || !s.canSubmit) return <WorkButton label="Submit assignment" icon="uploadTray" disabled={!s.canSubmit} onPress={() => setSure(true)} />;
  return (
    <View style={styles.ask}>
      <Text style={card.text}>{askText(s.work.attempts_max - s.work.attempts_used)}</Text>
      <WorkButton label="Yes, submit" icon="uploadTray" busy={s.busy === 'submit'} onPress={() => void send()} />
      <WorkButton label="Not yet" look="quiet" disabled={s.busy === 'submit'} onPress={() => setSure(false)} />
    </View>
  );
}

const styles = StyleSheet.create({ ask: { gap: Space.sm } });
