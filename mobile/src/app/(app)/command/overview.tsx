import { CommandRoute } from '@/features/command/kit/CommandRoute';
import { LiveCommandOverview } from '@/features/command/LiveCommandScreens';
import { OverviewDesk, OverviewPhone } from '@/features/command/views/OverviewViews';

/** Maple Command › Executive Overview: the North-Star metrics, retention, live classes and growth (`/(command)/overview`). */
export default function CommandOverviewScreen() {
  return <CommandRoute desk={OverviewDesk} phone={OverviewPhone} live={LiveCommandOverview} title="Executive Overview" subtitle="North-Star metrics, retention, live classes and growth" />;
}
