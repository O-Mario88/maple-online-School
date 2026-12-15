import { type Context, createContext } from 'react';

/**
 * Preserves one React Context identity across Metro Fast Refresh and Expo Web
 * async-require chunk reloads in dev so mounted providers and lazy-loaded screens
 * never disagree on context identity. Production builds call createContext directly.
 */
export function createAppContext<T>(key: string, defaultValue: T): Context<T> {
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    const slot = `__MAPLE_CTX_${key}__`;
    const g = globalThis as Record<string, unknown>;
    const existing = g[slot] as Context<T> | undefined;
    if (existing) return existing;
    const created = createContext<T>(defaultValue);
    g[slot] = created;
    return created;
  }
  return createContext<T>(defaultValue);
}
