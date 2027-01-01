import type { ReactNode } from 'react';

/** On the web the site's pages keep their own bar. */
export function SignedInSite({ children }: { page: string; children: ReactNode }) {
  return children;
}
