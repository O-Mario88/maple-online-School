/**
 * The page both Video Lessons and Recorded Live Lessons are drawn on (Edwin, 2 Jan 2027): the filters in a column on the
 * left as in the Library, the videos five across and four down with page numbers under them, and fewer across where there
 * is less room. On a phone the filters open from a button above the videos. It lays out on the width it has.
 */
import { type ComponentRef, type ReactNode, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import type { Picture } from '@/components/picture';
import { PageScroll } from '@/components/shell/PageScroll';
import { Button, useContentWidth, useShell } from '@/components/ui';
import { FILTER_COLUMN, FILTER_COLUMN_GAP } from '@/components/ui/filter-column';
import { PageNumbers } from '@/components/ui/page-numbers';
import { Sheet } from '@/components/ui/Sheet';
import { ControlHeight, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { PAGE_GUTTER, PAGE_GUTTER_PHONE, PAGE_MAX_WIDTH, PAGE_TOP } from '@/lib/layout';
import { gridColumns } from '@/lib/library/explore';
import { prefersReducedMotion } from '@/lib/motion';

import { useKept } from './kept';
import { VideoHead } from './VideoHead';
import { VideoPages, type VideoTab } from './VideoPages';

export const COLUMNS = 5;
export const ROWS = 4;
/** Five across and four down. */
export const PER_PAGE = COLUMNS * ROWS;
/** The narrowest a video's card gets: two still fit side by side on a phone, and five beside the filters on a small laptop. */
const CARD_MIN = 158;
const GAP = 16;
/** Where a phone page's own space above its first row starts, and below its last: the bottom bar floats over it. */
const TOP_PHONE = 16;
const BOTTOM = 110;

export interface VideoCardProps {
  title: string;
  /** The lines under the title: its lesson, its teacher and day. Its length is on its picture. */
  facts: readonly string[];
  thumb: (height: number) => ReactNode;
  /** Its views and the like, where they are recorded. */
  stats?: ReactNode;
  chip: ReactNode;
  menu?: ReactNode;
  /** None for a video that can't be opened any more. */
  onOpen?: () => void;
  locked?: boolean;
}

function Face({ onOpen, locked, style, children }: Pick<VideoCardProps, 'onOpen' | 'locked'> & { style?: object; children: ReactNode }) {
  if (!onOpen) return <View style={[style, s.gone]}>{children}</View>;
  return (
    <Pressable style={style} onPress={onOpen} accessibilityRole="button" accessibilityHint={locked ? 'Locked' : undefined}>
      {children}
    </Pressable>
  );
}

const THUMB_SHAPE = 9 / 16;
/** Enough for a class's name with its session on the narrowest card. */
const TITLE_LINES = 5;

function Card({ v, width }: { v: VideoCardProps; width: number }) {
  return (
    <View style={[s.card, { width }]}>
      <Face onOpen={v.onOpen} locked={v.locked}>
        {v.thumb(Math.round(width * THUMB_SHAPE))}
        <View style={s.cardBody}>
          <Text style={s.cardTitle} numberOfLines={TITLE_LINES}>
            {v.title}
          </Text>
          {v.facts.map((line) => (
            <Text key={line} style={s.cardFacts}>
              {line}
            </Text>
          ))}
          {v.stats}
        </View>
      </Face>
      <View style={s.cardFoot}>
        {v.chip}
        {v.menu}
      </View>
    </View>
  );
}

const ROW_THUMB = 78;

function Row({ v }: { v: VideoCardProps }) {
  return (
    <View style={s.row}>
      <Face onOpen={v.onOpen} locked={v.locked} style={s.rowMain}>
        <View style={s.rowThumb}>{v.thumb(ROW_THUMB)}</View>
        <View style={s.rowWords}>
          <Text style={s.cardTitle}>{v.title}</Text>
          {v.facts.map((line) => (
            <Text key={line} style={s.cardFacts}>
              {line}
            </Text>
          ))}
          {v.stats}
        </View>
      </Face>
      {v.chip}
      {v.menu}
    </View>
  );
}

function LayoutSwitch({ grid, onGrid }: { grid: boolean; onGrid: (grid: boolean) => void }) {
  return (
    <View style={s.views}>
      {([true, false] as const).map((kind) => (
        <Pressable
          key={String(kind)}
          style={[s.view, grid === kind && s.viewOn]}
          onPress={() => onGrid(kind)}
          accessibilityRole="button"
          accessibilityLabel={kind ? 'Grid view' : 'List view'}
          accessibilityState={{ selected: grid === kind }}>
          <Icon name={kind ? 'grid' : 'list'} size={18} color={grid === kind ? Maple.white : Maple.navy} />
        </Pressable>
      ))}
    </View>
  );
}

interface VideoShelfProps {
  tab: VideoTab;
  title: string;
  sub: string;
  hero: Picture | null;
  /** Above the filters and the videos, as wide as the page: what the learner was watching. */
  top?: (width: number) => ReactNode;
  search: ReactNode;
  filters: ReactNode;
  /** What the phone's button says is chosen, such as "Mathematics"; nothing when all are shown. */
  chosen?: string;
  heading: string;
  /** "1–20 of 34 lessons"; nothing while they are read. */
  count?: string;
  sort?: ReactNode;
  videos: readonly (VideoCardProps & { key: string })[];
  /** In place of the videos: they are being read, could not be, or there are none. */
  note?: ReactNode;
  page: number;
  pages: number;
  onPage: (page: number) => void;
  /** What the phone's box of filters closes with: "Show 12 lessons". */
  show: string;
}

export function VideoShelf(p: VideoShelfProps) {
  const { wide } = useShell();
  const [grid, setGrid] = useKept('videos.grid', true);
  const [choosing, setChoosing] = useState(false);
  const scroll = useRef<ComponentRef<typeof PageScroll>>(null);
  const videosY = useRef(0);
  const pad = wide ? PAGE_GUTTER : PAGE_GUTTER_PHONE;
  const inner = Math.max(CARD_MIN, Math.min(useContentWidth(), PAGE_MAX_WIDTH) - pad * 2);
  const room = wide ? inner - FILTER_COLUMN - FILTER_COLUMN_GAP : inner;
  const columns = gridColumns(room, CARD_MIN, GAP, COLUMNS);
  const width = Math.floor((room - GAP * (columns - 1)) / columns);
  const turn = (n: number) => {
    p.onPage(n);
    scroll.current?.scrollTo({ y: Math.max(0, videosY.current - GAP), animated: !prefersReducedMotion() });
  };
  return (
    <PageScroll ref={scroll} style={s.bg} keyboardShouldPersistTaps="handled">
      <View style={[s.page, { paddingHorizontal: pad, paddingTop: wide ? PAGE_TOP : TOP_PHONE }]}>
        <VideoPages open={p.tab} />
        <VideoHead hero={p.hero} title={p.title} sub={p.sub} phone={!wide} />
        {p.top?.(inner)}
        <View
          style={wide ? s.beside : s.below}
          onLayout={(e) => {
            videosY.current = e.nativeEvent.layout.y;
          }}>
          {wide ? (
            <View style={s.column} role="group" accessibilityLabel="Find a video">
              {p.search}
              {p.filters}
            </View>
          ) : (
            <View style={s.find}>
              {p.search}
              <Pressable style={s.choose} onPress={() => setChoosing(true)} accessibilityRole="button">
                <Icon name="sliders" size={16} color={Maple.navy} />
                <Text style={s.chooseText} numberOfLines={1}>
                  {p.chosen ? `Subjects and filters: ${p.chosen}` : 'Subjects and filters'}
                </Text>
                <Icon name="chevronDown" size={16} color={Maple.secondary} />
              </Pressable>
            </View>
          )}
          <View style={s.results}>
            <View style={s.head}>
              <View style={s.headWords}>
                <Text style={s.heading} accessibilityRole="header">
                  {p.heading}
                </Text>
                {p.count ? (
                  <Text style={s.count} accessibilityLiveRegion="polite">
                    {p.count}
                  </Text>
                ) : null}
              </View>
              {p.sort}
              {wide ? <LayoutSwitch grid={grid} onGrid={setGrid} /> : null}
            </View>
            {p.note ?? <View style={grid || !wide ? s.grid : s.list}>{p.videos.map(({ key, ...v }) => (grid || !wide ? <Card key={key} v={v} width={width} /> : <Row key={key} v={v} />))}</View>}
            {p.note ? null : <PageNumbers page={p.page} pages={p.pages} onPage={turn} label="Pages of videos" />}
          </View>
        </View>
      </View>
      <Sheet visible={choosing && !wide} title="Subjects and filters" onClose={() => setChoosing(false)}>
        {p.filters}
        <Button label={p.show} onPress={() => setChoosing(false)} />
      </Sheet>
    </PageScroll>
  );
}

const s = StyleSheet.create({
  bg: { flex: 1, backgroundColor: Maple.canvas },
  page: { width: '100%', maxWidth: PAGE_MAX_WIDTH, alignSelf: 'center', gap: Space.lg, paddingBottom: BOTTOM },
  beside: { flexDirection: 'row', alignItems: 'flex-start', gap: FILTER_COLUMN_GAP },
  below: { gap: Space.lg },
  column: { width: FILTER_COLUMN, gap: Space.md, padding: Space.md, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  find: { gap: Space.sm },
  choose: { minHeight: ControlHeight.touch, flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingHorizontal: Space.sm, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  chooseText: { ...TypeScale.label, flex: 1, fontWeight: '600', color: Maple.navy },
  results: { flexGrow: 1, flexShrink: 1, minWidth: 0, gap: Space.md },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.sm },
  headWords: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
  heading: { ...TypeScale.sectionTitle, color: Maple.navy },
  count: { ...TypeScale.meta, marginTop: 2, color: Maple.secondary },
  views: { flexDirection: 'row', gap: 6 },
  view: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  viewOn: { borderColor: Maple.navy, backgroundColor: Maple.navy },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  list: { gap: 10 },
  card: { overflow: 'hidden', justifyContent: 'space-between', borderRadius: Radii.tile, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  cardBody: { gap: 5, padding: 10 },
  cardTitle: { fontSize: 14, lineHeight: 18, fontWeight: '700', color: Maple.navy },
  cardFacts: { fontSize: 12, lineHeight: 17, color: Maple.body },
  cardFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, paddingHorizontal: 10, paddingBottom: 10 },
  gone: { opacity: 0.55 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, padding: 8, paddingRight: Space.sm, borderRadius: Radii.tile, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  rowMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  rowThumb: { width: 138 },
  rowWords: { flexGrow: 1, flexShrink: 1, minWidth: 0, gap: 4 },
});
