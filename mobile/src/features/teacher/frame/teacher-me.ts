/** Who the teacher frame's header shows on real builds: the signed-in teacher's name, account photo and unread alerts. */
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { useUnreadCount } from '@/lib/inbox/queries';
import { personPhoto } from '@/lib/person-photo';

import type { TeacherMe } from './TeacherFrame';

export function useTeacherMe(): TeacherMe {
  const me = useMe();
  const unread = useUnreadCount();
  return { name: me.data?.full_name ?? '', avatar: personPhoto(me.data?.photo_url, API_URL), notifications: unread.data ?? 0, mode: 'Teacher Mode' };
}
