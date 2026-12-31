import type { ReactNode } from 'react';

/** Above every pop-up. In a browser the root of the app reaches that far by itself; the iPhone has its own file. */
export function OverEverything({ children }: { children: ReactNode }) {
  return children;
}
