import { useState } from 'react';

import { createAppContext } from '@/lib/dev-context';

/** The heart on a live class page: whether the class is saved, and the press that changes it. */
export interface LiveSave {
  saved: boolean;
  toggle: () => void;
}

/** Real pages give the saved state from the API; without it (sample builds) the heart keeps it for the visit. */
export const LiveSaveContext = createAppContext<LiveSave | null>('LiveSave', null);

/** The heart's state: the page's saved list where one is given, else kept for the visit. */
export function useLiveSave(given: LiveSave | null): LiveSave {
  const [saved, setSaved] = useState(false);
  return given ?? { saved, toggle: () => setSaved((v) => !v) };
}
