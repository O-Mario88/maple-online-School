import type { ReactNode } from 'react';

/** Room for the keyboard under everything drawn. Only Android needs it: see KeyboardRoom.android.tsx. */
export function KeyboardRoom({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
