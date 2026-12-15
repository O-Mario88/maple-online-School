import { useContext } from 'react';

import { createAppContext } from '@/lib/dev-context';

/** Opens the role and school switcher sheet; present only inside the signed-in app shell. */
export interface Switcher {
  open: () => void;
  /** The current mode's title, for the header button. */
  label: string;
}

export const SwitcherContext = createAppContext<Switcher | null>('SWITCHER', null);

export function useSwitcher(): Switcher | null {
  return useContext(SwitcherContext);
}
