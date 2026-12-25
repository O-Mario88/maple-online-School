import { useEffect, useState } from 'react';

/** Seconds left of something the server said had `left` seconds at `since` (device time); null when it has no end. */
export function useSecondsLeft(left: number | null, since: number): number | null {
  const [now, setNow] = useState(() => Date.now());
  const over = left === null || now - since >= left * 1000;
  useEffect(() => {
    if (over) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [over, since]);
  if (left === null) return null;
  return Math.min(left, Math.max(0, Math.ceil(left - (now - since) / 1000)));
}
