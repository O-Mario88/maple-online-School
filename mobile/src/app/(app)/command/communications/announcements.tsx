import { CommandRoute } from '@/features/command/kit/CommandRoute';
import { LiveCommandComms } from '@/features/command/LiveCommandScreens';
import { AnnouncementsDesk, AnnouncementsPhone } from '@/features/command/views/CommsAnnouncements';

function LiveAnnouncements() {
  return <LiveCommandComms title="Announcements" />;
}

/** Maple Command › Communications › Announcements (`/(command)/communications/announcements`). */
export default function AnnouncementsScreen() {
  return <CommandRoute desk={AnnouncementsDesk} phone={AnnouncementsPhone} live={LiveAnnouncements} title="Announcements" subtitle="News for teachers, learners and parents" />;
}
