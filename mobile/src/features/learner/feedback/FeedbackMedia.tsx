import { Image } from '@/components/picture';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { usePlayback } from '@/features/learner/exam/Walkthrough';
import { chapterAt, mmss } from '@/lib/feedback';

import type { Feedback } from './FeedbackParts';

const NAVY = '#1E3E66';
const INK = '#111E32';
const BODY = '#4A5E75';
const MUTED = '#6A7E95';
const BORDER = '#E4EBF2';
const TEAL = '#1F8A68';
const TEAL_SOFT = '#E6F6EF';
const TEAL_TEXT = '#16684C';
const BLUE_SOFT = '#EAF1FA';

const ZOOMS = [1, 1.5, 2] as const;

function PageCanvas({ f, page, zoom, height }: { f: Feedback; page: number; zoom: number; height: number }) {
  const p = f.pages[page];
  if (!p) return null;
  return (
    <View style={[styles.pageCanvas, { height }]}>
      <Image
        source={p.image}
        style={[styles.pageImg, { transform: [{ scale: zoom }] }]}
        contentFit="contain"
        accessibilityLabel={p.note || `Annotated handwritten page ${page + 1}`}
      />
    </View>
  );
}

function FullScreenViewer({ f, open, onClose, start }: { f: Feedback; open: boolean; onClose: () => void; start: number }) {
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState(start);
  const [zoom, setZoom] = useState(1);
  const zi = ZOOMS.indexOf(zoom as (typeof ZOOMS)[number]);

  return (
    <Modal visible={open} animationType="fade" onRequestClose={onClose} transparent>
      <View style={[styles.fullScrim, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.fullHead}>
          <View style={styles.fullPager}>
            <Pressable
              style={styles.fullBtn}
              onPress={() => setPage(Math.max(0, page - 1))}
              disabled={page === 0}
              accessibilityRole="button"
              accessibilityLabel="Previous page">
              <Icon name="chevronLeft" size={16} color="#FFFFFF" />
            </Pressable>
            <Text style={styles.fullPagerText}>{`${page + 1} / ${f.pages.length}`}</Text>
            <Pressable
              style={styles.fullBtn}
              onPress={() => setPage(Math.min(f.pages.length - 1, page + 1))}
              disabled={page === f.pages.length - 1}
              accessibilityRole="button"
              accessibilityLabel="Next page">
              <Icon name="chevronRight" size={16} color="#FFFFFF" />
            </Pressable>
          </View>
          <View style={styles.fullZoom}>
            <Pressable
              style={styles.fullBtn}
              onPress={() => setZoom(ZOOMS[(zi + 1) % ZOOMS.length])}
              accessibilityRole="button"
              accessibilityLabel="Cycle zoom">
              <Text style={styles.fullPagerText}>{`${zoom}×`}</Text>
            </Pressable>
            <Pressable style={styles.fullBtn} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close full screen">
              <Icon name="close" size={18} color="#FFFFFF" />
            </Pressable>
          </View>
        </View>
        <ScrollView contentContainerStyle={styles.fullBody} maximumZoomScale={3}>
          <PageCanvas f={f} page={page} zoom={zoom} height={580} />
        </ScrollView>
      </View>
    </Modal>
  );
}

/** Screens 11 & 13: Annotated work viewer (Download PDF | 1 / 3 | 1× ▾ | expand, main page canvas, bottom < thumbs >). */
export function AnnotatedViewer({
  f,
  onDownload,
  compact = false,
  large = false,
}: {
  f: Feedback;
  onDownload: () => void;
  compact?: boolean;
  large?: boolean;
}) {
  const [page, setPage] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [full, setFull] = useState(false);

  const zi = ZOOMS.indexOf(zoom as (typeof ZOOMS)[number]);
  const go = (n: number) => {
    setPage(n);
    setZoom(1);
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.cardHeading}>Annotated work</Text>

      <View style={styles.toolbar}>
        <Pressable style={styles.downloadBtn} onPress={onDownload} accessibilityRole="button">
          <Icon name="download" size={13} color={INK} />
          <Text style={styles.downloadBtnText}>Download PDF</Text>
        </Pressable>

        <Text style={styles.pagerText}>{`${page + 1} / ${f.pages.length}`}</Text>

        <Pressable
          style={styles.zoomBtn}
          onPress={() => setZoom(ZOOMS[(zi + 1) % ZOOMS.length])}
          accessibilityRole="button"
          accessibilityLabel={`Zoom ${zoom}x`}>
          <Text style={styles.zoomText}>{`${zoom}×`}</Text>
          <Icon name="chevronDown" size={12} color={BODY} />
        </Pressable>

        <Pressable
          style={styles.iconBtn}
          onPress={() => setFull(true)}
          accessibilityRole="button"
          accessibilityLabel="Open full screen">
          <Icon name="expand" size={15} color={INK} />
        </Pressable>
      </View>

      <View style={styles.mainPageBox}>
        <PageCanvas f={f} page={page} zoom={zoom} height={compact ? 250 : large ? 460 : 340} />
      </View>

      <View style={styles.thumbBar}>
        <Pressable
          style={[styles.navArrow, page === 0 && styles.ctrlOff]}
          onPress={() => go(Math.max(0, page - 1))}
          disabled={page === 0}
          accessibilityRole="button"
          accessibilityLabel="Previous page">
          <Icon name="chevronLeft" size={16} color={INK} />
        </Pressable>

        <View style={styles.thumbsCenter}>
          {f.pages.map((p, i) => {
            const active = i === page;
            return (
              <Pressable
                key={i}
                style={[styles.thumbBox, active && styles.thumbBoxActive]}
                onPress={() => go(i)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Page ${i + 1}`}>
                <Image decorative source={p.thumb} style={styles.thumbImg} contentFit="cover" />
              </Pressable>
            );
          })}
        </View>

        <Pressable
          style={[styles.navArrow, page >= f.pages.length - 1 && styles.ctrlOff]}
          onPress={() => go(Math.min(f.pages.length - 1, page + 1))}
          disabled={page >= f.pages.length - 1}
          accessibilityRole="button"
          accessibilityLabel="Next page">
          <Icon name="chevronRight" size={16} color={INK} />
        </Pressable>
      </View>

      {full ? <FullScreenViewer f={f} open={full} onClose={() => setFull(false)} start={page} /> : null}
    </View>
  );
}

/** Screen 14: Video walkthrough card (16:9 video frame, teal scrubber, controls, Chapters / Transcript underline tabs). */
export function VideoWalkthroughCard({ f, compact = false }: { f: Feedback; expanded?: boolean; compact?: boolean }) {
  const v = f.video;
  const total = Math.max(1, v.seconds || 260);
  const p = usePlayback(total);
  const [muted, setMuted] = useState(false);
  const [cc, setCc] = useState(true);
  const [subTab, setSubTab] = useState<'Chapters' | 'Transcript'>('Chapters');

  const currentPos = p.pos || (v.chapters?.[1]?.at ?? 72);
  const pct = Math.min(100, Math.round((currentPos / total) * 100));
  const now = v.chapters?.length ? chapterAt(v.chapters, currentPos) : 0;
  const line = v.transcript?.length ? chapterAt(v.transcript, currentPos) : 0;

  const jump = (at: number) => {
    p.seek(at / total);
    if (!p.running) p.toggle();
  };

  const rows =
    subTab === 'Chapters'
      ? (v.chapters ?? []).map((c) => ({ at: c.at, text: c.title }))
      : (v.transcript ?? []).map((t) => ({ at: t.at, text: t.text }));
  const activeIdx = subTab === 'Chapters' ? now : line;

  return (
    <View style={styles.wrap}>
      <Text style={styles.cardHeading}>{v.title || 'Video walkthrough'}</Text>

      <Pressable
        style={[styles.videoFrame, compact && styles.videoFrameCompact]}
        onPress={p.toggle}
        accessibilityRole="button"
        accessibilityLabel={p.running ? 'Pause video walkthrough' : 'Play video walkthrough'}>
        <Image source={v.frame} style={styles.fill} contentFit="cover" accessibilityLabel="Teacher video walkthrough" />
        {cc && p.running && v.transcript?.[line] ? (
          <Text style={styles.caption}>{v.transcript[line].text}</Text>
        ) : null}
      </Pressable>

      <View style={styles.videoTrack}>
        <View style={[styles.videoFill, { width: `${pct}%` }]} />
      </View>

      <View style={styles.videoControls}>
        <Pressable onPress={p.toggle} accessibilityRole="button" accessibilityLabel={p.running ? 'Pause' : 'Play'} hitSlop={8}>
          <Icon name={p.running ? 'pause' : 'play'} size={16} color={INK} />
        </Pressable>
        <Text style={styles.videoClock}>{`${mmss(currentPos)} / ${mmss(total)}`}</Text>
        <Pressable onPress={() => setMuted((m) => !m)} accessibilityRole="button" accessibilityLabel={muted ? 'Unmute' : 'Mute'} hitSlop={8}>
          <Icon name={muted ? 'volumeOff' : 'volume'} size={16} color={INK} />
        </Pressable>
        <Pressable onPress={() => setCc((c) => !c)} accessibilityRole="button" accessibilityLabel="Toggle captions" hitSlop={8}>
          <Text style={[styles.ccText, !cc && styles.ccOff]}>CC</Text>
        </Pressable>
        <Pressable onPress={p.toggle} accessibilityRole="button" accessibilityLabel="Fullscreen video" hitSlop={8}>
          <Icon name="expand" size={15} color={INK} />
        </Pressable>
      </View>

      <View style={styles.subTabs} accessibilityRole="tablist">
        {(['Chapters', 'Transcript'] as const).map((t) => {
          const active = subTab === t;
          return (
            <Pressable
              key={t}
              style={styles.subTab}
              onPress={() => setSubTab(t)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}>
              <Text style={[styles.subTabText, active && styles.subTabTextActive]}>{t}</Text>
              {active ? <View style={styles.subTabLine} /> : null}
            </Pressable>
          );
        })}
      </View>

      <View style={styles.chapterList}>
        {rows.map((r, i) => {
          const tileBg = i % 2 === 0 ? TEAL_SOFT : BLUE_SOFT;
          const iconColor = i % 2 === 0 ? TEAL_TEXT : NAVY;
          return (
            <Pressable
              key={`${r.at}-${i}`}
              style={[styles.chapterRow, i > 0 && styles.rowBorder, i === activeIdx && styles.chapterRowOn]}
              onPress={() => jump(r.at)}
              accessibilityRole="button">
              <View style={[styles.tile, { backgroundColor: tileBg }]}>
                <Icon name="play" size={14} color={iconColor} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.chapterTitle}>{r.text}</Text>
                <Text style={styles.chapterAt}>{mmss(r.at)}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  fill: { width: '100%', height: '100%' },
  wrap: { gap: 14 },
  cardHeading: { fontSize: 16.5, fontWeight: '800', color: INK, letterSpacing: -0.2 },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  downloadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 13,
    height: 36,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#D6E0EC',
    backgroundColor: '#FFFFFF',
  },
  downloadBtnText: { fontSize: 12.5, fontWeight: '600', color: INK },
  pagerText: { fontSize: 13, fontWeight: '600', color: INK },
  zoomBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    height: 34,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D6E0EC',
    backgroundColor: '#FFFFFF',
  },
  zoomText: { fontSize: 12.5, fontWeight: '600', color: INK },
  iconBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  mainPageBox: {
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#F6F4EC',
  },
  pageCanvas: { width: '100%', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  pageImg: { width: '100%', height: '100%' },
  thumbBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingTop: 4,
  },
  thumbsCenter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 24, flex: 1 },
  navArrow: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  ctrlOff: { opacity: 0.35 },
  thumbBox: {
    width: 48,
    height: 54,
    borderRadius: 7,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: BORDER,
    backgroundColor: '#F7F5EE',
  },
  thumbBoxActive: { borderColor: NAVY, borderWidth: 2 },
  thumbImg: { width: '100%', height: '100%' },
  videoFrame: {
    width: '100%',
    height: 290,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#10203A',
    position: 'relative',
  },
  videoFrameCompact: { height: 204 },
  caption: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(13, 25, 42, 0.85)',
    color: '#FFFFFF',
    fontSize: 12.5,
    lineHeight: 18,
  },
  videoTrack: { width: '100%', height: 4.5, borderRadius: 99, backgroundColor: '#DCE5F0', overflow: 'hidden' },
  videoFill: { height: '100%', borderRadius: 99, backgroundColor: TEAL },
  videoControls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2 },
  videoClock: { fontSize: 13, fontWeight: '600', color: INK, fontVariant: ['tabular-nums'] },
  ccText: { fontSize: 12.5, fontWeight: '800', color: INK },
  ccOff: { color: MUTED, opacity: 0.5 },
  subTabs: { flexDirection: 'row', gap: 18, borderBottomWidth: 1, borderBottomColor: BORDER },
  subTab: { paddingBottom: 10, position: 'relative' },
  subTabText: { fontSize: 13, fontWeight: '600', color: MUTED },
  subTabTextActive: { color: INK, fontWeight: '700' },
  subTabLine: { position: 'absolute', left: 0, right: 0, bottom: -1, height: 2.5, backgroundColor: NAVY, borderRadius: 2 },
  chapterList: { gap: 0 },
  chapterRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderRadius: 8 },
  rowBorder: { borderTopWidth: 1, borderTopColor: '#EDF2F7' },
  chapterRowOn: { backgroundColor: '#F7FAFE' },
  tile: { width: 34, height: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  chapterTitle: { fontSize: 13.5, fontWeight: '700', color: INK },
  chapterAt: { fontSize: 12, color: MUTED, marginTop: 2 },
  fullScrim: { flex: 1, backgroundColor: 'rgba(10, 20, 34, 0.92)', paddingHorizontal: 16 },
  fullHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  fullPager: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  fullZoom: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  fullBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullPagerText: { fontSize: 13.5, fontWeight: '700', color: '#FFFFFF' },
  fullBody: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
});
