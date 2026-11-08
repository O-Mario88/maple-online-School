/** How many conversations have a message the signed-in person hasn't read, by the Messages page's own rule. */
import { useMe } from '@/lib/auth/auth-context';

import { useMarks } from './marks';
import { useThreads } from './queries';
import { folderCount } from './view';

export function useUnreadMessages(): number {
  const threads = useThreads();
  const me = useMe();
  const marks = useMarks();
  if (!threads.data || !me.data) return 0;
  return folderCount(threads.data, 'unread', marks, me.data.full_name);
}
