import { Image } from '@/components/picture';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { PlayerControls, usePlayback } from '@/features/learner/exam/Walkthrough';
import { chapterAt, mmss } from '@/lib/feedback';

import type { Feedback } from './FeedbackParts';

const NAVY = '#2A4A73';
const INK = '#13233A';
const BODY = '#445870';
const MUTED = '#667B94';
const BORDER = '#DCE5F0';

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
              onPress={() => setZoom(ZOOMS[Math.max(0, zi - 1)])}
              disabled={zi <= 0}
              accessibilityRole="button"
              accessibilityLabel="Zoom out">
              <Icon name="minus" size={16} color="#FFFFFF" />
            </Pressable>
            <Text style={styles.fullPagerText}>{`${Math.round(zoom * 100)}%`}</Text>
            <Pressable
              style={styles.fullBtn}
              onPress={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, zi + 1)])}
              disabled={zi >= ZOOMS.length - 1}
              accessibilityRole="button"
              accessibilityLabel="Zoom in">
              <Icon name="plus" size={16} color="#FFFFFF" />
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

/** Right-column Annotated Work card with vertical numbered thumbnails 1/2/3, pager, zoom, fullscreen & Download PDF (matches Image 3). */
export function AnnotatedViewer({ f, onDownload, compact = false }: { f: Feedback; onDownload: () => void; compact?: boolean }) {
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
      <View style={styles.headRow}>
        <View style={styles.headLeft}>
          <Icon name="image" size={17} color={NAVY} />
          <Text style={styles.cardHeading}>Annotated work</Text>
        </View>
        <Pressable style={styles.downloadBtn} onPress={onDownload} accessibilityRole="button">
          <Icon name="download" size={13} color={INK} />
          <Text style={styles.downloadBtnText}>Download PDF</Text>
        </Pressable>
      </View>

      <View style={[styles.viewerSplit, compact && styles.viewerSplitCompact]}>
        <View style={styles.mainPageBox}>
          <PageCanvas f={f} page={page} zoom={zoom} height={compact ? 260 : 340} />
        </View>

        <View style={compact ? styles.thumbRailPhone : styles.thumbRail}>
          {f.pages.map((p, i) => {
            const active = i === page;
            return (
              <Pressable
                key={i}
                style={[styles.thumbBox, compact && styles.thumbBoxPhone, active && styles.thumbBoxActive]}
                onPress={() => go(i)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Page ${i + 1}`}>
                <Image decorative source={p.thumb} style={styles.thumbImg} contentFit="cover" />
                <View style={[styles.thumbBadge, active && styles.thumbBadgeActive]}>
                  <Text style={[styles.thumbBadgeText, active && styles.thumbBadgeTextActive]}>{i + 1}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.bottomBar}>
        <View style={styles.pagerGroup}>
          <Pressable
            style={[styles.ctrlBtn, page === 0 && styles.ctrlOff]}
            onPress={() => go(Math.max(0, page - 1))}
            disabled={page === 0}
            accessibilityRole="button"
            accessibilityLabel="Previous page">
            <Icon name="chevronLeft" size={14} color={INK} />
          </Pressable>
          <Text style={styles.pagerText}>{`${page + 1} / ${f.pages.length}`}</Text>
          <Pressable
            style={[styles.ctrlBtn, page >= f.pages.length - 1 && styles.ctrlOff]}
            onPress={() => go(Math.min(f.pages.length - 1, page + 1))}
            disabled={page >= f.pages.length - 1}
            accessibilityRole="button"
            accessibilityLabel="Next page">
            <Icon name="chevronRight" size={14} color={INK} />
          </Pressable>
        </View>

        <View style={styles.zoomGroup}>
          <View style={styles.zoomPill}>
            <Pressable
              style={styles.zoomStep}
              onPress={() => setZoom(ZOOMS[Math.max(0, zi - 1)])}
              disabled={zi <= 0}
              accessibilityRole="button"
              accessibilityLabel="Zoom out">
              <Icon name="minus" size={13} color={INK} />
            </Pressable>
            <Text style={styles.zoomText}>{`${Math.round(zoom * 100)}%`}</Text>
            <Pressable
              style={styles.zoomStep}
              onPress={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, zi + 1)])}
              disabled={zi >= ZOOMS.length - 1}
              accessibilityRole="button"
              accessibilityLabel="Zoom in">
              <Icon name="plus" size={13} color={INK} />
            </Pressable>
          </View>
          <Pressable
            style={styles.ctrlBtn}
            onPress={() => setFull(true)}
            accessibilityRole="button"
            accessibilityLabel="Open full screen">
            <Icon name="expand" size={14} color={INK} />
          </Pressable>
        </View>
      </View>

      {full ? <FullScreenViewer f={f} open={full} onClose={() => setFull(false)} start={page} /> : null}
    </View>
  );
}

export function AnnotatedStrip({ f }: { f: Feedback }) {
  return <AnnotatedViewer f={f} onDownload={() => {}} compact />;
}

/** Compact Video Walkthrough card (matches Image 3) that expands or opens interactive player with chapters & transcript. */
export function VideoWalkthroughCard({ f, expanded = false, compact = false }: { f: Feedback; expanded?: boolean; compact?: boolean }) {
  const v = f.video;
  const [playerOpen, setPlayerOpen] = useState(expanded);
  const total = Math.max(1, v.seconds || 318);
  const p = usePlayback(total);
  const [muted, setMuted] = useState(false);
  const [cc, setCc] = useState(true);
  const [subTab, setSubTab] = useState<'Chapters' | 'Transcript'>('Chapters');

  const formatDur = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const now = v.chapters?.length ? chapterAt(v.chapters, p.pos) : 0;
  const line = v.transcript?.length ? chapterAt(v.transcript, p.pos) : 0;
  const jump = (at: number) => {
    p.seek(at / total);
    if (!p.running) p.toggle();
  };

  if (playerOpen) {
    const rows = subTab === 'Chapters' ? (v.chapters ?? []).map((c) => ({ at: c.at, text: c.title })) : (v.transcript ?? []);
    const activeIdx = subTab === 'Chapters' ? now : line;
    return (
      <View style={styles.playerWrap}>
        <View style={styles.headRow}>
          <Text style={styles.cardHeading}>{v.title || 'Video walkthrough'}</Text>
          {!expanded ? (
            <Pressable onPress={() => setPlayerOpen(false)} accessibilityRole="button" accessibilityLabel="Collapse video player">
              <Icon name="close" size={16} color={MUTED} />
            </Pressable>
          ) : null}
        </View>
        <View style={styles.playerBox}>
          <Pressable style={styles.playerFrame} onPress={p.toggle} accessibilityRole="button" accessibilityLabel={p.running ? 'Pause video' : 'Play video'}>
            <Image source={v.frame} style={styles.fill} contentFit="cover" accessibilityLabel="Teacher video walkthrough" />
            {!p.running ? (
              <View style={styles.playOverlay}>
                <Icon name="playFill" size={20} color="#FFFFFF" />
              </View>
            ) : null}
            {cc && p.running && v.transcript?.[line] ? (
              <Text style={styles.caption}>{v.transcript[line].text}</Text>
            ) : null}
          </Pressable>
          <PlayerControls total={total} p={p} muted={muted} onMute={() => setMuted((m) => !m)} cc={cc} onCc={() => setCc((c) => !c)} />
        </View>
        <View style={styles.subTabs}>
          {(['Chapters', 'Transcript'] as const).map((t) => (
            <Pressable key={t} style={[styles.subTab, subTab === t && styles.subTabActive]} onPress={() => setSubTab(t)} accessibilityRole="tab">
              <Text style={[styles.subTabText, subTab === t && styles.subTabTextActive]}>{t}</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.chapterList}>
          {rows.map((r, i) => (
            <Pressable
              key={`${r.at}-${i}`}
              style={[styles.chapterRow, i === activeIdx && styles.chapterRowOn]}
              onPress={() => jump(r.at)}
              accessibilityRole="button">
              <Text style={styles.chapterAt}>{mmss(r.at)}</Text>
              <Text style={styles.chapterText}>{r.text}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    );
  }

  return (
    <Pressable
      style={[styles.videoCardRow, compact && styles.videoCardRowCompact]}
      onPress={() => {
        setPlayerOpen(true);
        if (!p.running) p.toggle();
      }}
      accessibilityRole="button"
      accessibilityLabel={`Play ${v.title || 'Video walkthrough'}`}>
      <View style={[styles.videoThumbBox, compact && styles.videoThumbBoxCompact]}>
        <Image source={v.frame} style={styles.fill} contentFit="cover" accessibilityLabel="Teacher video walkthrough thumbnail" />
        <View style={styles.thumbPlayCircle}>
          <Icon name="playFill" size={15} color="#FFFFFF" />
        </View>
        <View style={styles.durBadge}>
          <Text style={styles.durText}>{formatDur(total)}</Text>
        </View>
      </View>
      <View style={styles.flex}>
        <Text style={styles.videoTitle}>{v.title || 'Video walkthrough'}</Text>
        <Text style={styles.videoSub}>
          {v.subtitle || 'A step-by-step explanation of the solution, including the correct units and common mistakes to avoid.'}
        </Text>
      </View>
    </Pressable>
  );
}

export function VideoFeedback({ f }: { f: Feedback; phone?: boolean; startTab?: 'Chapters' | 'Transcript' }) {
  return <VideoWalkthroughCard f={f} expanded />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  fill: { width: '100%', height: '100%' },
  wrap: { gap: 12 },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  headLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardHeading: { fontSize: 16.5, fontWeight: '700', color: INK, letterSpacing: -0.2 },
  downloadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    height: 31,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#CBD7E6',
    backgroundColor: '#FFFFFF',
  },
  downloadBtnText: { fontSize: 12.5, fontWeight: '600', color: INK },
  viewerSplit: { flexDirection: 'row', alignItems: 'stretch', gap: 12 },
  viewerSplitCompact: { flexDirection: 'column' },
  mainPageBox: {
    flex: 1,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#D6E1EE',
    backgroundColor: '#F5F3EC',
  },
  pageCanvas: { width: '100%', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  pageImg: { width: '100%', height: '100%' },
  thumbRail: { width: 72, gap: 10 },
  thumbRailPhone: { flexDirection: 'row', gap: 10 },
  thumbBox: {
    width: 72,
    height: 82,
    borderRadius: 7,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: '#D6E1EE',
    backgroundColor: '#F7F5EE',
    position: 'relative',
  },
  thumbBoxPhone: { width: 64, height: 68 },
  thumbBoxActive: { borderColor: NAVY, borderWidth: 2 },
  thumbImg: { width: '100%', height: '100%' },
  thumbBadge: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD7E6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbBadgeActive: { backgroundColor: NAVY, borderColor: NAVY },
  thumbBadgeText: { fontSize: 11, fontWeight: '700', color: INK },
  thumbBadgeTextActive: { color: '#FFFFFF' },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 4,
    gap: 10,
  },
  pagerGroup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  ctrlBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#D6E1EE',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctrlOff: { opacity: 0.4 },
  pagerText: { fontSize: 12.5, fontWeight: '700', color: INK },
  zoomGroup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  zoomPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    height: 30,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#D6E1EE',
    backgroundColor: '#FFFFFF',
  },
  zoomStep: { padding: 2 },
  zoomText: { fontSize: 12.5, fontWeight: '600', color: INK, minWidth: 38, textAlign: 'center' },
  videoCardRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  videoCardRowCompact: { flexDirection: 'column', alignItems: 'stretch', gap: 12 },
  videoThumbBox: {
    width: 178,
    height: 102,
    borderRadius: 9,
    overflow: 'hidden',
    backgroundColor: '#13233A',
    position: 'relative',
  },
  videoThumbBoxCompact: { width: '100%', height: 170 },
  thumbPlayCircle: {
    position: 'absolute',
    left: '50%',
    top: '50%',
    marginLeft: -20,
    marginTop: -20,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(19, 35, 58, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.65)',
  },
  durBadge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: 'rgba(13, 25, 42, 0.82)',
  },
  durText: { fontSize: 11, fontWeight: '700', color: '#FFFFFF' },
  videoTitle: { fontSize: 16.5, fontWeight: '700', color: INK },
  videoSub: { marginTop: 4, fontSize: 12.5, lineHeight: 18, color: BODY },
  playerWrap: { gap: 10 },
  playerBox: { borderRadius: 10, overflow: 'hidden', backgroundColor: '#13233A' },
  playerFrame: { width: '100%', height: 196, position: 'relative' },
  playOverlay: {
    position: 'absolute',
    left: '50%',
    top: '50%',
    marginLeft: -24,
    marginTop: -24,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(19, 35, 58, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  caption: {
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: 'rgba(13, 25, 42, 0.85)',
    color: '#FFFFFF',
    fontSize: 12,
    lineHeight: 17,
  },
  subTabs: { flexDirection: 'row', gap: 8, borderBottomWidth: 1, borderBottomColor: BORDER },
  subTab: { paddingVertical: 7, paddingHorizontal: 10, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  subTabActive: { borderBottomColor: NAVY },
  subTabText: { fontSize: 12.5, fontWeight: '600', color: MUTED },
  subTabTextActive: { color: NAVY },
  chapterList: { gap: 4 },
  chapterRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 7, borderRadius: 6 },
  chapterRowOn: { backgroundColor: '#EEF4FB' },
  chapterAt: { fontSize: 11.5, fontWeight: '700', color: NAVY, width: 38 },
  chapterText: { flex: 1, fontSize: 12, lineHeight: 17, color: INK },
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
