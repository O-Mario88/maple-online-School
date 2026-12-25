import { CommandRoute } from '@/features/command/kit/CommandRoute';
import { EngagementSampleDesk, EngagementSamplePhone, ENGAGEMENT_TITLE } from '@/features/command/users-growth/EngagementViews';
import { LiveEngagement } from '@/features/command/users-growth/LiveEngagement';

/** Maple Command › Users & Growth › Engagement: how often people come, what they use, and study beside mastery. */
export default function EngagementScreen() {
  return <CommandRoute desk={EngagementSampleDesk} phone={EngagementSamplePhone} live={LiveEngagement} title={ENGAGEMENT_TITLE} subtitle="How often people come and what they use" />;
}
