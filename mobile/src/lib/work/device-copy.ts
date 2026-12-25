import { useMemo } from 'react';

import { useMe } from '@/lib/auth/auth-context';

import { dropUnsent, keepUnsent, readUnsent } from './unsent';

/** The device's own copy of one piece of unsent work, so a lost connection or a closed app loses no words. */
export interface DeviceCopy<T> {
  readonly read: () => T | null;
  /** Whether the device kept it; it may be full. */
  readonly keep: (unsent: T) => boolean;
  readonly drop: () => void;
}

/**
 * This learner's copy of `work`, or null until it is known who they are. `from` reads what the device kept, and
 * answers null for what it cannot read, such as work kept by an earlier version of the app; it must not change.
 */
export function useDeviceCopy<T>(work: string, from: (kept: unknown) => T | null): DeviceCopy<T> | null {
  const me = useMe().data?.id;
  return useMemo(() => {
    if (me === undefined) return null;
    return { read: () => from(readUnsent(me, work)), keep: (unsent) => keepUnsent(me, work, unsent), drop: () => dropUnsent(me, work) };
  }, [me, work, from]);
}
