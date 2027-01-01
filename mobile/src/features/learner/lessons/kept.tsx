/**
 * What a learner chose on one of a page's tabs, kept while they look at another: the search, the filters, the list they
 * were on. It goes when they leave the page.
 */
import { createContext, type ReactNode, useContext, useState } from 'react';

const Store = createContext<Map<string, unknown> | null>(null);

export function KeptTabs({ children }: { children: ReactNode }) {
  const [store] = useState(() => new Map<string, unknown>());
  return <Store.Provider value={store}>{children}</Store.Provider>;
}

/** useState whose value is there again when its tab is opened again. */
export function useKept<T>(name: string, first: T): [T, (v: T) => void] {
  const store = useContext(Store);
  const [value, setValue] = useState<T>(() => (store?.has(name) ? (store.get(name) as T) : first));
  return [
    value,
    (v) => {
      store?.set(name, v);
      setValue(v);
    },
  ];
}
