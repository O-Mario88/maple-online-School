import type { Submitted } from '@/lib/api/use-submit';
import { toast } from '@/lib/toast';

/** True when a School Network write went through; a refusal is shown, and a press while one is running is ignored. */
export function sent(result: Submitted<unknown>): boolean {
  if (result.status === 'failed') toast(result.error.message);
  return result.status === 'done';
}
