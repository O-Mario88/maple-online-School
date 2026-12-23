import { useState } from 'react';

import { Banner, Button, Card, ErrorText, ToggleRow } from '@/components/ui';

/** The three things a parent or guardian allows, by the key the API keeps them under. */
export type ConsentKey = 'video_off' | 'message_teachers' | 'leaderboards';

export interface ConsentAsk {
  key: ConsentKey;
  label: string;
  on: boolean;
}

/** Whose account it is and what is asked: the sample's in a design build, the emailed link's in a real one. */
export interface ConsentFacts {
  child: string;
  age?: number;
  school: string;
  asks: readonly ConsentAsk[];
}

export type Allowed = Record<ConsentKey, boolean>;

interface ConsentViewProps {
  c: ConsentFacts;
  /** The guardian agrees, with the switches as they left them. */
  onAgree: (allowed: Allowed) => void;
  onNotNow: () => void;
  busy?: boolean;
  /** Why the answer didn't go through, if it didn't. */
  problem?: string | null;
}

const standing = (asks: readonly ConsentAsk[]) => Object.fromEntries(asks.map((a) => [a.key, a.on])) as Allowed;

/**
 * Inventory 5, the approved design: a parent or guardian agrees to a learner's account and chooses what they may do.
 * No name is asked and no age is stated (Edwin, 23 Dec 2026): a child a parent has agreed to, or claimed, is welcome.
 */
export function ConsentView({ c, onAgree, onNotNow, busy = false, problem }: ConsentViewProps) {
  const [allowed, setAllowed] = useState<Allowed>(() => standing(c.asks));
  const age = typeof c.age === 'number' ? ` (${c.age})` : '';
  const through = c.school ? `Through ${c.school}. ` : '';
  return (
    <>
      <Banner tone="info" title={`${c.child}${age} wants to join Maple`} body={`${through}Children need a parent's say-so.`} />
      <Card title="What you allow" subtitle="Change any of these later in Settings" icon="hand">
        {c.asks.map((a) => (
          <ToggleRow key={a.key} label={a.label} initial={a.on} onChange={(on) => setAllowed((was) => ({ ...was, [a.key]: on }))} />
        ))}
      </Card>
      <ErrorText message={problem} />
      <Button label="I agree, open the account" icon="check" onPress={() => onAgree(allowed)} busy={busy} />
      <Button label="Not now" variant="ghost" compact onPress={onNotNow} disabled={busy} />
    </>
  );
}
