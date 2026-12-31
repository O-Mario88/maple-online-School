import { toast } from '@/lib/toast';

/**
 * The choice after this one, for a box that steps through its choices when it is pressed. With one choice there is
 * nothing to step to, so it says so and changes nothing (audit A114).
 */
export function stepChoice(value: string, options: readonly string[], onChange: (next: string) => void): void {
  if (options.length < 2) {
    toast(`“${value}” is the only choice here.`);
    return;
  }
  onChange(options[(options.indexOf(value) + 1) % options.length]);
}
