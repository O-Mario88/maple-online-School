/** Taking set work back from its learners, or throwing a draft away. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { PageButton, TextBox } from '@/features/learner/activity/parts';
import { Drawer, Problem } from '@/features/teacher/marking/marking-parts';
import { toast } from '@/lib/toast';

export const WITHDRAW_REASON_MAX = 500;

export interface EndAssignment {
  readonly withdraw: (id: number, reason: string) => Promise<void>;
  readonly remove: (id: number) => Promise<void>;
}

interface EndWorkProps {
  readonly id: number;
  readonly title: string;
  /** Learners have it now; a draft was never set for anybody. */
  readonly isSet: boolean;
  readonly end: EndAssignment;
  readonly onClose: () => void;
}

export function EndWork({ id, title, isSet, end, onClose }: EndWorkProps) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const finish = async () => {
    setError(null);
    try {
      await (isSet ? end.withdraw(id, reason.trim()) : end.remove(id));
      toast(isSet ? `Withdrew “${title}”.` : `Deleted “${title}”.`);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.');
    }
  };
  return (
    <Drawer visible title={isSet ? 'Withdraw this assignment' : 'Delete this draft'} onClose={onClose}>
      <Text style={ui.strong}>{title}</Text>
      {isSet ? <TextBox tall label="Why (learners see this)" value={reason} onChangeText={setReason} maxLength={WITHDRAW_REASON_MAX} /> : null}
      <View style={styles.note}>
        <Text style={styles.noteText}>
          {isSet
            ? 'It leaves the list of everyone who hasn’t handed it in, and they and their parents are told. Those who have handed it in keep their work and their mark. You can change it and set it again.'
            : 'It was never set, so no learner has seen it. It can’t be brought back.'}
        </Text>
      </View>
      <Problem says={error} />
      <PageButton block look="danger" label={isSet ? 'Withdraw it and tell them' : 'Delete the draft'} disabled={isSet && !reason.trim()} onPress={finish} />
      <PageButton block look="quiet" label={isSet ? 'Keep it set' : 'Keep the draft'} onPress={onClose} />
    </Drawer>
  );
}

const styles = StyleSheet.create({
  note: { padding: Space.sm, borderRadius: Radii.controlLarge, backgroundColor: Maple.blueSelected },
  noteText: { ...TypeScale.bodySecondary, color: Maple.body },
});
