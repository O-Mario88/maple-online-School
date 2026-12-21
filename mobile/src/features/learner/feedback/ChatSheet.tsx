import { useState } from 'react';
import { StyleSheet, Text, TextInput } from 'react-native';

import { Sheet, SheetButton } from '@/components/ui/Sheet';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { MAX_MESSAGE, MODERATION_HELP, moderate } from '@/lib/squad';

interface ChatSheetProps {
  readonly teacher: string;
  readonly visible: boolean;
  readonly onClose: () => void;
  readonly send: (body: string) => Promise<void>;
}

/** The learner's first message to the teacher who marked their work. It passes the same safety check here and on the API. */
export function ChatSheet({ teacher, visible, onClose, send }: ChatSheetProps) {
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');
  const press = async () => {
    const check = moderate(text);
    if (!check.ok) {
      setProblem(MODERATION_HELP[check.reason]);
      return;
    }
    try {
      await send(check.text);
      setText('');
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Could not send. Please try again.');
    }
  };
  return (
    <Sheet visible={visible} title={`Message ${teacher}`} onClose={onClose}>
      <TextInput
        style={styles.input}
        value={text}
        onChangeText={(v) => {
          setText(v);
          setProblem('');
        }}
        multiline
        maxLength={MAX_MESSAGE}
        placeholder="Ask about your feedback"
        placeholderTextColor={Maple.muted}
        accessibilityLabel={`Message to ${teacher}`}
      />
      {problem ? (
        <Text style={styles.problem} accessibilityLiveRegion="polite">
          {problem}
        </Text>
      ) : null}
      <SheetButton primary label="Send message" busyLabel="Sending…" onPress={press} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  input: { ...TypeScale.bodySecondary, minHeight: 110, padding: Space.sm, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.borderStrong, color: Maple.navy, textAlignVertical: 'top' },
  problem: { ...TypeScale.meta, color: Maple.errorText },
});
