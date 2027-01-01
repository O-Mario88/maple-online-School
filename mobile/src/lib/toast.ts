/**
 * One app-wide toast: any screen calls toast('…') and the host in the root layout shows it
 * for as long as it takes to read. A newer message replaces an older one and is not cut short by its timer.
 */

/** The least time a message stays. */
export const TOAST_MS = 2800;
const LONGEST_MS = 10_000;
const TO_NOTICE_MS = 1000;
/** Three words a second, a slow reader's pace. */
const PER_WORD_MS = 330;

/** How long a message stays: a refusal that gives its reason needs longer than "Saved". */
export function toastMs(text: string): number {
  const words = text.trim().split(/\s+/).length;
  return Math.min(LONGEST_MS, Math.max(TOAST_MS, TO_NOTICE_MS + words * PER_WORD_MS));
}

let message: string | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());

export function toast(text: string): void {
  message = text;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    message = null;
    timer = null;
    emit();
  }, toastMs(text));
  emit();
}

export function currentToast(): string | null {
  return message;
}

export function subscribeToast(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
