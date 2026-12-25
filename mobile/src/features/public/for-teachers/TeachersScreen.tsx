/**
 * The public For Teachers page (Dec 2026 reference): the hero with its highlights, the feature strip,
 * why teach on Maple beside the steps to start and a teacher's words, and the join banner. Sample builds
 * draw mock/teachers.ts; real builds draw the page Maple stored (GET /api/v1/site/teachers/), or the
 * built-in one until Maple stores one.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PageScroll } from '@/components/shell/PageScroll';
import { Loading } from '@/components/ui';
import { Maple, Space } from '@/constants/maple';
import { LightOnly } from '@/hooks/use-theme';
import { mockData } from '@/lib/mock';

import type { Gutter } from '../about/AboutHero';
import { HomeNav, navInsets } from '../HomeNav';
import { PUBLIC_WIDE } from '../palette';
import { BUILT_IN_TEACHERS, type TeachersPage } from './teachers';
import { useSiteTeachers } from './teachers-api';
import { TeachersBody, TeachersJoin } from './TeachersBody';
import { TeachersFeatures, TeachersHero } from './TeachersHero';

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <LightOnly>
      <SafeAreaView style={s.safe} edges={['top', 'left', 'right']}>
        <HomeNav active="For Teachers" />
        <PageScroll style={s.scroll} contentContainerStyle={s.content}>
          {children}
        </PageScroll>
      </SafeAreaView>
    </LightOnly>
  );
}

/** The page runs from the top bar's logo to its last button, on every width. */
export function TeachersView({ page, wide, gutter }: { page: TeachersPage; wide: boolean; gutter: Gutter }) {
  return (
    <>
      <TeachersHero page={page} wide={wide} gutter={gutter} />
      <View style={[s.column, wide && s.columnWide, { paddingLeft: gutter.left, paddingRight: gutter.right }]}>
        <TeachersFeatures features={page.features} wide={wide} />
        <TeachersBody page={page} wide={wide} />
        <TeachersJoin page={page} wide={wide} />
      </View>
    </>
  );
}

/** A real build: the page Maple stored, or the built-in one until it stores one. */
function LiveTeachers({ wide, gutter }: { wide: boolean; gutter: Gutter }) {
  const stored = useSiteTeachers();
  if (stored === undefined) return <Loading label="Loading the For Teachers page" />;
  return <TeachersView page={stored ?? BUILT_IN_TEACHERS} wide={wide} gutter={gutter} />;
}

export function TeachersScreen() {
  const sample = useMemo(() => mockData()?.publicPages.teachersPage, []);
  const { width } = useWindowDimensions();
  const wide = width >= PUBLIC_WIDE;
  const gutter = navInsets(width);
  return <Frame>{sample ? <TeachersView page={sample} wide={wide} gutter={gutter} /> : <LiveTeachers wide={wide} gutter={gutter} />}</Frame>;
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Maple.surface },
  scroll: { backgroundColor: Maple.canvas },
  content: { paddingBottom: Space.xxxl },
  column: { gap: Space.xxl },
  columnWide: { gap: Space.xxxl },
});
