import { type ReactNode, useContext, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { REF_WIDTH } from './types';
import { type RefTrim, refFit } from '@/lib/layout';
import { PageScale } from '@/lib/page-scale';
import { useUiScaleRef } from '@/lib/ui-scale';

/**
 * Lays its children out at the reference design's width (1536px unless given) and scales the
 * result to `width`, so desktop pages keep the reference's exact proportions
 * on any screen from about 1200px up. `trim` crops the reference's own side margins, so its content
 * fills `width` and lines up with the top bar. Its children can read the scale they are drawn at (`PageScale`), so a
 * page title can be written at the size that comes out as the standard's on screen.
 */
export function RefScale({ width, refWidth = REF_WIDTH, trim, children }: { width: number; refWidth?: number; trim?: RefTrim; children: ReactNode }) {
  const [height, setHeight] = useState(0);
  const { scale, shift } = refFit(width, refWidth, trim);
  const scaled = useUiScaleRef(scale);
  const drawn = useContext(PageScale) * scale;
  return (
    // Until the content is measured the box keeps its natural height: a clipped box of no height is never drawn on phones, so it would never be measured.
    <View style={[styles.outer, { width, height: height ? height * scale : undefined }]}>
      <View ref={scaled} style={[styles.inner, { width: refWidth, transform: shift ? [{ translateX: shift }, { scale }] : [{ scale }] }]} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
        <PageScale.Provider value={drawn}>{children}</PageScale.Provider>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Centred in the room it is given (a page wider than the content width shows margins either side).
  outer: { overflow: 'hidden', alignSelf: 'center' },
  inner: { width: REF_WIDTH, transformOrigin: 'top left' },
});
