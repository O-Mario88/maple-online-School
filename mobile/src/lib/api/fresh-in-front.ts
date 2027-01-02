import { useIsFocused } from 'expo-router';
import { useEffect, useRef } from 'react';

/**
 * A page left open behind another keeps what it read then. Wrap a read in this where somebody else moves the work on
 * meanwhile (a class sent back, a decision made), and it is read again when the page comes back into view.
 */
export function useFreshInFront<Q extends { readonly refetch: () => unknown }>(query: Q): Q {
  const inFront = useIsFocused();
  const before = useRef(inFront);
  const readAgain = query.refetch;
  useEffect(() => {
    if (inFront && !before.current) void readAgain();
    before.current = inFront;
  }, [inFront, readAgain]);
  return query;
}
