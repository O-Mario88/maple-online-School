import { useParentKind } from '@/features/parent/parent-menu';
import { commandTabs } from '@/features/command/kit/CommandFrame';
import { PortalTabBar, portalTabsFor } from '@/features/portal/PortalFrame';
import { usePortal } from '@/lib/portal-context';

import { TabBar } from './TabBar';

/**
 * The bottom bar for a signed-in page outside the app shell (the universities directory), as the shell draws it under
 * that role's own pages: the parent's, the school's and Command's designed tabs, or the shared bar.
 */
export function PortalTabs({ path }: { path: string }) {
  const { portal } = usePortal();
  const kind = useParentKind(portal === 'parent');
  if (portal === 'command') return <PortalTabBar tabs={commandTabs(path)} menu="command" />;
  const tabs = portalTabsFor(portal, path, kind);
  return tabs ? <PortalTabBar tabs={tabs} menu={portal} /> : <TabBar />;
}
