import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';

import { PageScroll } from '@/components/shell/PageScroll';
import { useContentWidth } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { RefScale } from '@/features/public/home/RefScale';
import { PAGE_GUTTER, PAGE_TOP } from '@/lib/layout';
import { PageScale } from '@/lib/page-scale';

/** The room a teacher's designed page has under the shell's header, and the scale it is drawn at to fill it. */
export function teacherPageFit(contentWidth: number, refWidth: number): { room: number; scale: number } {
  const room = Math.max(0, contentWidth - 2 * PAGE_GUTTER);
  if (room <= 0 || refWidth <= 0) return { room: 0, scale: 1 };
  return { room, scale: room / refWidth };
}

/**
 * A teacher's designed desktop page under the shell's one header and menu. The page is laid out at its design's
 * width and drawn to fill the page box every page uses: the Accounting page's ground, 26 in and 22 below the header,
 * as wide as the header's row at most. Its parts read the scale (`useTitleType`) to write a title that is 32 on screen.
 */
export function TeacherPage({ refWidth, children }: { refWidth: number; children: ReactNode }) {
  const fit = teacherPageFit(useContentWidth(), refWidth);
  return (
    <PageScroll style={styles.ground} contentContainerStyle={styles.box}>
      <PageScale.Provider value={fit.scale}>
        {fit.room > 0 ? (
          <RefScale width={fit.room} refWidth={refWidth}>
            {children}
          </RefScale>
        ) : (
          children
        )}
      </PageScale.Provider>
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  ground: { backgroundColor: Maple.canvas },
  box: { paddingHorizontal: PAGE_GUTTER, paddingTop: PAGE_TOP, paddingBottom: 30 },
});
