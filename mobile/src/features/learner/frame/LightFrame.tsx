import { type ComponentRef, type ReactNode, useRef } from 'react';
import { type ScrollView, StyleSheet, View } from 'react-native';

import { ScrollHost } from '@/components/shell/bring-into-view';
import { PageScroll } from '@/components/shell/PageScroll';

import { useContentWidth } from '@/components/ui';
import { RefScale } from '@/features/public/home/RefScale';
import { Maple } from '@/constants/maple';
import { PAGE_TOP, pageContentWidth } from '@/lib/layout';

/** The light learner pages' references are 1536px wide, sidebar included. */
export const LIGHT_REF_WIDTH = 1536;
/** The references' sidebar, now drawn once by the app shell. */
const REF_SIDE = 186;
/** The main column's width in the references. */
export const LIGHT_MAIN_WIDTH = LIGHT_REF_WIDTH - REF_SIDE;
/** The main column's own side margins; trimmed so its content lines up with the top bar. */
const MAIN_PAD = { left: 20, right: 16 } as const;

export const L = {
  navy: Maple.navyDeep,
  ink: Maple.navy,
  body: Maple.body,
  muted: Maple.secondary,
  blue: Maple.blue,
  line: Maple.border,
  canvas: Maple.canvas,
  white: Maple.surface,
  green: Maple.successText,
  soft: Maple.blueSoft,
} as const;

/**
 * The light learner page: the reference's main column, scaled to the room beside the app's one
 * header and sidebar (the app shell draws those; this frame no longer does). `above` is drawn over it at the page's own
 * size, as every other page draws it.
 */
export function LightFrame({ above, children }: { above?: ReactNode; children: ReactNode }) {
  const width = useContentWidth();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  return (
    <PageScroll ref={scroll} style={s.root}>
      {above ? <View style={[s.above, { width: pageContentWidth(width) }]}>{above}</View> : null}
      <RefScale width={pageContentWidth(width)} refWidth={LIGHT_MAIN_WIDTH} trim={MAIN_PAD}>
        <View style={s.main}>
          <ScrollHost.Provider value={scroll}>{children}</ScrollHost.Provider>
        </View>
      </RefScale>
    </PageScroll>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: L.canvas },
  above: { alignSelf: 'center', paddingTop: PAGE_TOP },
  main: { width: LIGHT_MAIN_WIDTH, minHeight: 954, paddingLeft: MAIN_PAD.left, paddingRight: MAIN_PAD.right, paddingTop: 20, paddingBottom: 24, backgroundColor: L.canvas },
});
