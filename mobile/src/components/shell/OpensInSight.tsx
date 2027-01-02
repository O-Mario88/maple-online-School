import { type ReactNode, useState } from 'react';
import { View } from 'react-native';

import { useNextInSight } from './bring-into-view';

/**
 * A part that appears on a page already open, such as a form or the message that work was sent: the page goes to it.
 * `who` names what is shown, null when nothing is. It goes again once the part is laid out, since Android scrolls no
 * further than the page's height before the part was on it. Keep it on the page while
 * nothing is shown: first drawn with something in it, it moves nothing. The page gives its scroll through `ScrollHost`.
 */
export function OpensInSight({ who, children }: { who: string | null; children: ReactNode }) {
  const [laidOut, setLaidOut] = useState<string | null>(null);
  if (who === null && laidOut !== null) setLaidOut(null);
  const open = who !== null;
  const place = useNextInSight(who, open && laidOut === who, open);
  return open ? (
    <View key={who} ref={place} collapsable={false} onLayout={() => setLaidOut(who)}>
      {children}
    </View>
  ) : null;
}
