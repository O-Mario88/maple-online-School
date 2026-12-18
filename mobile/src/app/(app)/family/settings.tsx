import { useLocalSearchParams } from 'expo-router';
import { Fragment, useMemo } from 'react';

import { useShell } from '@/components/ui';
import { LiveParentSettings } from '@/features/parent/settings/LiveParentSettings';
import { SettingsDesk, SettingsPhone } from '@/features/parent/settings/SettingsViews';
import { mockData } from '@/lib/mock';

/**
 * Inventory 58 and 52: children, the Sunday digest and privacy. The menu's Children item opens it with ?tab=children:
 * a change of tab parameter opens the page afresh on its Children tab, whichever tab was open.
 */
export default function FamilySettingsScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const p = mock?.portal.parent;
  // Design builds show Verified Children & Guardian Notification Settings (`/(parent)/settings`).
  const page = !p ? <LiveParentSettings /> : wide ? <SettingsDesk p={p} /> : <SettingsPhone p={p} />;
  return <Fragment key={tab ?? 'settings'}>{page}</Fragment>;
}
