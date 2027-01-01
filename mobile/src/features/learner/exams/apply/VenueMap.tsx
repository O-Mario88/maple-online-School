/**
 * Where an exam centre's venues are: placed by their stored coordinates on a plain plan, north up, with a true scale
 * bar. Maple has no map provider, so it draws no streets. Shared by the Centre step and the visit's pages.
 */
import { useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';

import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { L } from '@/features/learner/frame/LightFrame';

import { type ApiVenue, venuePlan } from './centreStep';

const HEIGHT = 220;
const PAD = 56;
/** Below this width a venue's label is its board code alone; the card's title names the venues. */
const ROOMY = 560;
/** A venue label's widest is half the plan, less its pin, and never narrower than this. */
const CALLOUT_GAP = 32;
const CALLOUT_MIN = 120;
/** Room beyond the bar's end for its distance label. */
const SCALE_LABEL_ROOM = 24;

export function VenueMap({ venues, title, height = HEIGHT }: { venues: readonly ApiVenue[]; title: string; height?: number }) {
  const [width, setWidth] = useState(0);
  const plan = venuePlan(venues, { width, height, pad: PAD });
  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));
  const roomy = width >= ROOMY;
  return (
    <View style={[s.plan, { height }]} onLayout={onLayout} accessibilityLabel={`Plan of ${title}`}>
      {width > 0 && plan.points.length === 0 ? <Text style={s.planEmpty}>{"Maple hasn't recorded where this centre is yet."}</Text> : null}
      {width > 0
        ? plan.points.map((p) => {
            const v = venues.find((x) => x.id === p.id);
            // A venue right of centre has its label on its left, so the label stays inside the plan.
            const flip = p.x > width / 2;
            const at = flip ? { right: width - p.x - 12, flexDirection: 'row-reverse' as const } : { left: p.x - 12 };
            return (
              <View key={p.id} style={[s.pin, at, { top: p.y - 12 }]}>
                <View style={s.marker}>
                  <View style={s.markerDot} />
                </View>
                <View style={[s.callout, { maxWidth: Math.max(width / 2 - CALLOUT_GAP, CALLOUT_MIN) }]}>
                  {roomy ? <Text style={s.calloutName}>{v?.name}</Text> : null}
                  <Text style={roomy ? s.small : s.calloutName}>{roomy ? `(${v?.code})` : v?.code}</Text>
                </View>
              </View>
            );
          })
        : null}
      <Text style={s.north} accessibilityLabel="North is up">
        N ↑
      </Text>
      {plan.scale.metres > 0 ? (
        <View style={s.scale} accessible accessibilityLabel={`Scale: ${plan.scale.label}`}>
          <View style={[s.scaleLabels, { width: plan.scale.pixels + SCALE_LABEL_ROOM }]}>
            <Text style={s.scaleText}>0</Text>
            <Text style={s.scaleText}>{plan.scale.label}</Text>
          </View>
          <View style={[s.scaleBar, { width: plan.scale.pixels }]}>
            <View style={s.scaleTick} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  small: { ...TypeScale.bodySecondary, color: L.body },
  plan: { borderRadius: Radii.control, overflow: 'hidden', backgroundColor: Maple.canvas, borderWidth: 1, borderColor: Maple.border },
  planEmpty: { ...TypeScale.bodySecondary, color: L.body, textAlign: 'center', padding: Space.xl },
  pin: { position: 'absolute', flexDirection: 'row', alignItems: 'flex-start', gap: Space.xs },
  marker: { width: 24, height: 24, borderRadius: Radii.pill, backgroundColor: L.navy, borderWidth: 3, borderColor: Maple.white, alignItems: 'center', justifyContent: 'center' },
  markerDot: { width: 6, height: 6, borderRadius: Radii.pill, backgroundColor: Maple.white },
  callout: { backgroundColor: L.white, borderWidth: 1, borderColor: Maple.borderStrong, borderRadius: Radii.control, paddingHorizontal: Space.sm, paddingVertical: Space.xxs },
  calloutName: { ...TypeScale.label, fontWeight: '600', color: L.navy },
  north: { ...TypeScale.label, fontWeight: '700', color: L.body, position: 'absolute', top: Space.sm, right: Space.md },
  scale: { position: 'absolute', left: Space.md, bottom: Space.sm, backgroundColor: L.white, borderRadius: Radii.control, paddingHorizontal: Space.sm, paddingVertical: Space.xxs },
  scaleLabels: { flexDirection: 'row', justifyContent: 'space-between' },
  scaleText: { ...TypeScale.meta, color: L.navy },
  scaleBar: { height: 6, borderLeftWidth: 2, borderRightWidth: 2, borderBottomWidth: 2, borderColor: L.navy, alignItems: 'center' },
  scaleTick: { width: 2, height: 4, backgroundColor: L.navy, marginTop: 2 },
});
