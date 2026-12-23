/**
 * International Exam Centre Directory (Edwin's School Connect mockup 02, approved 19 Dec 2026): the verified centres of
 * every country Maple registers candidates in, each with its board's centre number, the school that registers and where
 * candidates sit. The design build draws the sample; the real page passes its actions (LiveDirectory).
 */
import { StyleSheet, Text, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Button, usePageTitle } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { L } from '@/features/learner/frame/LightFrame';
import { PAGE_TITLE } from '@/lib/fonts/type';

import { Crumbs, Frame } from '../centres/CentresFrame';
import { CountryFlag } from './CountryFlag';
import type { DirectoryCentre, DirectoryPage } from './directory';

/** What the real page does when a control is pressed; the design build leaves them out. */
export interface DirectoryLive {
  onHome?: () => void;
  onDiscover?: () => void;
  onDetails?: (centre: DirectoryCentre) => void;
}

interface Props {
  page: DirectoryPage;
  live?: DirectoryLive;
}

/** From this width the two boxes stand side by side, as in the mockup. */
const BOXES_WIDTH = 1280;

function Box({ title, note, rows, strong, even }: { title: string; note?: string; rows: DirectoryCentre['sitting']; strong: readonly string[]; even: boolean }) {
  return (
    <View style={[s.box, even && s.boxEven]}>
      <View style={s.boxHead}>
        <Text style={s.boxTitle}>
          {title}
          {note ? <Text style={s.boxNote}> {note}</Text> : null}
        </Text>
      </View>
      {rows.map(([label, value], i) => (
        <View key={label} style={[s.row, i > 0 && s.rowLine]}>
          <Text style={s.label}>{label}:</Text>
          <Text style={[s.value, strong.includes(label) && s.bold]}>{value}</Text>
        </View>
      ))}
    </View>
  );
}

function CentrePanel({ centre, live, phone }: { centre: DirectoryCentre; live?: DirectoryLive; phone?: boolean }) {
  const side = useWindowDimensions().width >= BOXES_WIDTH;
  return (
    <View style={s.panel}>
      <View style={s.head}>
        <Text style={s.heading} accessibilityRole="header" aria-level={2}>
          {centre.heading}
        </Text>
        {phone ? null : <View style={s.headRule} />}
        <View style={s.pill}>
          <Text style={s.pillText}>
            {centre.numberLabel}: <Text style={s.pillNumber}>{centre.number || 'Not recorded yet'}</Text>
          </Text>
        </View>
      </View>
      <View style={[s.body, phone && s.bodyPhone]}>
        <View style={[s.country, phone && s.countryPhone]}>
          <View style={s.flag}>
            <CountryFlag country={centre.country} />
          </View>
          {centre.country ? <Text style={s.countryName}>{centre.country}</Text> : null}
        </View>
        <View style={[s.photo, phone ? s.photoPhone : s.photoDesk]}>
          {centre.photo ? <Image source={centre.photo} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel={`${centre.name} campus`} /> : <Icon name="campus" size={44} color={Maple.blueLine} />}
        </View>
        <View style={[s.boxes, !phone && s.boxesDesk, side && s.boxesSide]}>
          <Box title="Registration School" note="(via Maple Online School)" rows={centre.registration} strong={['School Name']} even={side} />
          <Box title={centre.sittingTitle} rows={centre.sitting} strong={['Centre Name', 'Centre Code']} even={side} />
        </View>
        <View style={phone ? undefined : s.action}>
          <Button label="View Details" icon="arrowRight" block accessibilityHint={`Opens ${centre.name}`} onPress={() => live?.onDetails?.(centre)} />
        </View>
      </View>
    </View>
  );
}

function Directory({ page, live, phone }: Props & { phone?: boolean }) {
  const titleType = usePageTitle();
  return (
    <Frame phone={phone}>
      <View>
        <Crumbs live={live} here="International directory" />
        <Text style={[s.title, phone && s.titlePhone, titleType]} {...PAGE_TITLE}>
          {page.title}
        </Text>
        <Text style={s.subtitle}>International Exam Centre Directory</Text>
        <Text style={s.intro}>{page.intro}</Text>
      </View>
      {page.centres.length === 0 ? (
        <View style={[s.panel, s.none]}>
          <Text style={s.intro}>No verified exam centre is taking external candidates yet.</Text>
        </View>
      ) : (
        page.centres.map((c) => <CentrePanel key={c.id} centre={c} live={live} phone={phone} />)
      )}
    </Frame>
  );
}

export const DirectoryDesk = (props: Props) => <Directory {...props} />;
export const DirectoryPhone = (props: Props) => <Directory {...props} phone />;

const s = StyleSheet.create({
  bold: { fontWeight: '700' },
  title: { ...TypeScale.displayTitle, color: L.navy },
  titlePhone: { ...TypeScale.pageTitle },
  subtitle: { ...TypeScale.sectionTitle, color: L.body },
  intro: { ...TypeScale.body, color: L.body },
  none: { padding: Space.xl },
  panel: { backgroundColor: L.white, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.panel, overflow: 'hidden' },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.md, backgroundColor: Maple.blue, paddingHorizontal: Space.lg, paddingVertical: Space.sm },
  heading: { ...TypeScale.sectionTitle, color: L.white },
  headRule: { width: 1, alignSelf: 'stretch', backgroundColor: Maple.blueLine },
  pill: { backgroundColor: Maple.blueSoft, borderRadius: Radii.control, paddingHorizontal: Space.md, paddingVertical: Space.xxs },
  pillText: { ...TypeScale.bodySecondary, color: L.navy },
  pillNumber: { fontWeight: '700' },
  body: { flexDirection: 'row', alignItems: 'center', gap: Space.md, padding: Space.md },
  bodyPhone: { flexDirection: 'column', alignItems: 'stretch' },
  country: { width: 124, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', gap: Space.xs, paddingRight: Space.md, borderRightWidth: 1, borderRightColor: Maple.border },
  countryPhone: { width: undefined, flexDirection: 'row', justifyContent: 'flex-start', gap: Space.md, paddingRight: 0, borderRightWidth: 0 },
  flag: { width: 108 },
  countryName: { ...TypeScale.cardTitle, fontWeight: '700', color: L.navy },
  photo: { borderRadius: Radii.control, overflow: 'hidden', backgroundColor: Maple.blueSoft, alignItems: 'center', justifyContent: 'center' },
  photoDesk: { flex: 1, alignSelf: 'stretch', minHeight: 150 },
  photoPhone: { height: 170 },
  boxes: { gap: Space.md },
  boxesDesk: { flex: 1.4 },
  boxesSide: { flex: 2.6, flexDirection: 'row' },
  box: { borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control, overflow: 'hidden' },
  boxEven: { flex: 1, minWidth: 0 },
  boxHead: { backgroundColor: Maple.blueSoft, paddingHorizontal: Space.sm, paddingVertical: Space.xs },
  boxTitle: { ...TypeScale.bodySecondary, fontWeight: '700', color: L.navy },
  boxNote: { fontWeight: '400' },
  row: { flexDirection: 'row', gap: Space.sm, marginHorizontal: Space.sm, paddingVertical: Space.xs },
  rowLine: { borderTopWidth: 1, borderTopColor: Maple.border },
  label: { ...TypeScale.meta, color: L.body, width: 88 },
  value: { ...TypeScale.meta, color: L.navy, flex: 1, minWidth: 0 },
  action: { width: 148 },
});
