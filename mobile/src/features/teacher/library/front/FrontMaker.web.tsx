/** Web: draws the front of each file on the screen that has none yet, one at a time, and keeps it. It shows nothing. */
import { useEffect, useState } from 'react';

import { bytesOf, type FrontMakerProps, frontKey, nextFront } from './waiting';

export function FrontMaker({ files, save }: FrontMakerProps) {
  const [tried, setTried] = useState<readonly string[]>([]);
  const next = nextFront(files, tried);
  const key = next ? frontKey(next) : '';
  useEffect(() => {
    if (!next?.drawFrom) return undefined;
    let open = true;
    const { uri, mime } = next.drawFrom;
    void import('./draw-front')
      .then((m) => m.drawFront(uri, mime))
      .then((picture) => (open ? save(next, { blob: new Blob([bytesOf(picture)], { type: 'image/jpeg' }), name: 'front.jpg' }) : undefined))
      // A file that can't be drawn (one with a password, say) keeps its drawn cover.
      .catch(() => undefined)
      .finally(() => {
        if (open) setTried((t) => [...t, key]);
      });
    return () => {
      open = false;
    };
    // One file at a time: the list is read again once this one is done.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return null;
}
