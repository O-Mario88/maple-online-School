import { useState } from 'react';

import { Button, ErrorText, Field, Type } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { toast } from '@/lib/toast';

const LONGEST_MINUTES = 12 * 60;

/** What is wrong with a recording's address or length, or nothing. */
export function recordingProblem(link: string, minutes: string): string | null {
  if (!/^https?:\/\/\S+\.\S+$/i.test(link.trim())) return 'Paste the recording’s web address, starting with https://.';
  const n = Number(minutes.trim());
  if (!Number.isInteger(n) || n < 1 || n > LONGEST_MINUTES) return 'Write how long the recording is in whole minutes, such as 45.';
  return null;
}

/** The box a teacher adds a class's recording in, by its web address. */
export function AddRecording({ visible, onClose, add }: { visible: boolean; onClose: () => void; add: (url: string, seconds: number) => Promise<string | undefined> }) {
  const [link, setLink] = useState('');
  const [minutes, setMinutes] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const put = async () => {
    const wrong = recordingProblem(link, minutes) ?? (await add(link.trim(), Number(minutes) * 60)) ?? null;
    setProblem(wrong);
    if (wrong) return;
    setLink('');
    setMinutes('');
    toast('The recording is with the class. Learners can watch it from the lesson.');
    onClose();
  };
  return (
    <Sheet visible={visible} title="Add a recording" onClose={onClose}>
      <Type role="bodySecondary">Paste the link to the recording. Make sure your learners can open it without asking you.</Type>
      <Field label="Web address" value={link} onChangeText={setLink} placeholder="https://" autoCapitalize="none" keyboardType="url" />
      <Field label="Length in minutes" value={minutes} onChangeText={setMinutes} placeholder="45" keyboardType="number-pad" />
      {problem ? <ErrorText message={problem} /> : null}
      <Button label="Add Recording" onPress={put} />
    </Sheet>
  );
}
