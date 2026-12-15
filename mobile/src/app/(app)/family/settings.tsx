import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { LiveParentSettings } from '@/features/parent/settings/LiveParentSettings';
import { SettingsDesk, SettingsPhone } from '@/features/parent/settings/SettingsViews';
import { mockData } from '@/lib/mock';

/** Inventory 58 and 52: children, the Sunday digest and privacy. */
export default function FamilySettingsScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  if (!mock) return <LiveParentSettings />;
  // Design builds show Verified Children & Guardian Notification Settings (`/(parent)/settings`).
  const p = mock.portal.parent;
  return wide ? <SettingsDesk p={p} /> : <SettingsPhone p={p} />;
}
