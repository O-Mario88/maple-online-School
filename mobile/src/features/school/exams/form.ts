/** What the school's examination forms share. */
import { useState } from 'react';

/** What a save answers: nothing when it went through, or why it didn't. */
export type Saved = Promise<string>;

export interface SheetProps<T> {
  onSave: (v: T) => Saved;
  onClose: () => void;
}

/** The years a date may fall in: those of the board's last day and the year before it. */
export const yearsTo = (day: string): number[] => {
  const last = Number(day.slice(0, 4)) || new Date().getFullYear();
  return [last - 1, last];
};

/** Runs a save, keeping the form open with the reason when it is refused. */
export function useSave<T>({ onSave, onClose }: SheetProps<T>) {
  const [problem, setProblem] = useState('');
  const save = async (value: T | string) => {
    if (typeof value === 'string') return setProblem(value);
    const refused = await onSave(value);
    if (refused) return setProblem(refused);
    return onClose();
  };
  return { problem, save };
}
