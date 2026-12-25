import { CommandRoute } from '@/features/command/kit/CommandRoute';
import { LiveRegions } from '@/features/command/users-growth/LiveRegions';
import { REGIONS_TITLE, RegionsSampleDesk, RegionsSamplePhone } from '@/features/command/users-growth/RegionsViews';

/** Maple Command › Users & Growth › Regions: each country's people, schools and revenue, server health and launches. */
export default function RegionsScreen() {
  return <CommandRoute desk={RegionsSampleDesk} phone={RegionsSamplePhone} live={LiveRegions} title={REGIONS_TITLE} subtitle="Every country, how its servers answer and where to open next" />;
}
