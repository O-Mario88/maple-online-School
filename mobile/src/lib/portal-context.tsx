/**
 * Which portal the person is using right now. Someone who teaches and is also
 * a parent can switch without signing out; the choice lasts for the session.
 */
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useCallback, useContext, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Loading } from '@/components/ui/primitives';
import { Maple } from '@/constants/maple';
import { useMe } from '@/lib/auth/auth-context';
import { createAppContext } from '@/lib/dev-context';
import { mockApi } from '@/lib/mock';
import { type Portal, PORTALS, portalsFor } from '@/lib/navigation';

interface PortalState {
  portal: Portal;
  portals: readonly Portal[];
  setPortal: (portal: Portal) => void;
}

const PortalContext = createAppContext<PortalState | null>('PORTAL', null);

// The last choice, kept outside React: switching modes navigates home, and on iOS and Android that
// can rebuild this provider, which would otherwise forget the choice and fall back to the default.
let lastChosen: Portal | null = null;

export function PortalProvider({ children }: { children: ReactNode }) {
  const me = useMe();
  const queryClient = useQueryClient();
  const [chosen, setChosen] = useState<Portal | null>(() => lastChosen);

  const setPortal = useCallback(
    (next: Portal) => {
      lastChosen = next;
      setChosen(next);
      const mock = mockApi();
      if (mock) {
        mock.shared.setActiveDemoByPortal(next);
        void queryClient.invalidateQueries({ queryKey: ['me'] });
      }
    },
    [queryClient],
  );

  const value = useMemo<PortalState>(() => {
    const mock = mockApi();
    const portals: readonly Portal[] = mock ? PORTALS : me.data ? portalsFor(me.data) : ['learner'];
    const defaultPortal = mock ? mock.shared.getActiveDemoAccount().portal : portals[0];
    // Fall back to the main portal if the choice no longer applies.
    const portal = chosen && portals.includes(chosen) ? chosen : defaultPortal;
    return { portal, portals, setPortal };
  }, [me.data, chosen, setPortal]);
  // Until the account has loaded nobody's portal is known, and guessing one would open the wrong home. A visitor
  // browsing free, or someone with no connection, isn't loading an account, so they go straight in.
  if (me.isLoading && !mockApi()) {
    return (
      <View style={styles.wait}>
        <Loading label="Loading your account" />
      </View>
    );
  }
  return <PortalContext.Provider value={value}>{children}</PortalContext.Provider>;
}

export function usePortal(): PortalState {
  const state = useContext(PortalContext);
  if (!state) throw new Error('usePortal must be used inside PortalProvider');
  return state;
}

/** The portal in use, for parts also drawn outside the signed-in app: null there. */
export function useOptionalPortal(): Portal | null {
  return useContext(PortalContext)?.portal ?? null;
}

const styles = StyleSheet.create({
  wait: { flex: 1, justifyContent: 'center', backgroundColor: Maple.blueSoft },
});
