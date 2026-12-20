import { Image } from '@/components/picture';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { mmss, waveform } from '@/lib/feedback';

import type { Work, WorkState } from './useWork';

const NAVY = '#1E3E66';
const DARK_VIEW = '#10203A';
const INK = '#111E32';
const BODY = '#4A5E75';
const MUTED = '#6A7E95';
const BORDER = '#DCE5F0';
const SOFT_BG = '#F3F7FC';
const TEAL = '#1F8A68';
const TEAL_SOFT = '#E6F6EF';
const TEAL_TEXT = '#16684C';
const AMBER_SOFT = '#FEF3E1';
const AMBER_TEXT = '#9A5D12';

const WAVE_BARS = waveform(44);

/** Screen 6: Camera Scanner (Scan handwritten work + Auto scan on + dark viewfinder + Gallery/Capture/Retake + Use scans). */
export function ScannerCard({ s }: { s: WorkState }) {
  const sc = s.scanner;
  const page = sc.pages[sc.current];

  return (
    <View style={styles.wrap}>
      <View style={styles.headRow}>
        <Text style={styles.heading}>Scan handwritten work</Text>
        <Pressable
          style={[styles.autoPill, !sc.auto && styles.autoPillOff]}
          onPress={() => sc.setAuto(!sc.auto)}
          accessibilityRole="switch"
          accessibilityState={{ checked: sc.auto }}
          accessibilityLabel="Auto scan">
          <Icon name="check" size={12} color={sc.auto ? TEAL_TEXT : MUTED} />
          <Text style={[styles.autoPillText, !sc.auto && styles.autoPillTextOff]}>
            {sc.auto ? 'Auto scan on' : 'Auto scan off'}
          </Text>
        </Pressable>
      </View>

      <View style={styles.viewfinder}>
        <View style={styles.scanFrame}>
          {page ? (
            <Image
              source={page}
              style={styles.fill}
              contentFit="cover"
              accessibilityLabel={`Scanned page ${sc.current + 1}`}
            />
          ) : (
            <Text style={styles.emptyShot}>Tap Capture to scan a page</Text>
          )}
        </View>
        {sc.capturing ? (
          <View style={styles.capturingBadge}>
            <Text style={styles.capturingText}>Finding page edges…</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.scanActions}>
        <Pressable style={styles.outlineBtn} onPress={() => sc.capture('gallery')} accessibilityRole="button">
          <Icon name="gallery" size={15} color={INK} />
          <Text style={styles.outlineBtnText}>Gallery</Text>
        </Pressable>
        <Pressable style={styles.captureBtn} onPress={() => sc.capture('scan')} accessibilityRole="button">
          <Icon name="camera" size={15} color="#FFFFFF" />
          <Text style={styles.captureBtnText}>{sc.capturing ? 'Capturing…' : 'Capture'}</Text>
        </Pressable>
        <Pressable
          style={styles.outlineBtn}
          onPress={() => sc.capture('retake')}
          disabled={sc.pages.length === 0}
          accessibilityRole="button">
          <Text style={styles.outlineBtnText}>Retake</Text>
        </Pressable>
      </View>

      <View style={styles.thumbsRow}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbsList}>
          {sc.pages.map((p, i) => (
            <Pressable
              key={i}
              style={[styles.thumb, i === sc.current && styles.thumbActive]}
              onPress={() => sc.setCurrent(i)}
              accessibilityRole="button"
              accessibilityState={{ selected: i === sc.current }}
              accessibilityLabel={`Page ${i + 1}`}>
              <Image decorative source={p} style={styles.fill} contentFit="cover" />
            </Pressable>
          ))}
        </ScrollView>
        <View style={styles.pagesMeta}>
          <Text style={styles.pagesCount}>{`${sc.pages.length} of ${sc.maxPages} pages`}</Text>
          <Text style={styles.pagesSub}>
            {sc.pages.length > 0 ? `Page ${sc.current + 1} selected` : 'No pages scanned'}
          </Text>
        </View>
        <Pressable
          style={styles.trashBtn}
          onPress={() => sc.remove(sc.current)}
          disabled={sc.pages.length === 0}
          accessibilityRole="button"
          accessibilityLabel="Remove selected scan">
          <Icon name="trash" size={16} color={BODY} />
        </Pressable>
      </View>

      <Pressable style={styles.primaryInlineBtn} onPress={s.useScans} accessibilityRole="button">
        <Icon name="check" size={14} color="#FFFFFF" />
        <Text style={styles.primaryInlineText}>Use scans</Text>
      </Pressable>
    </View>
  );
}

export function ScannerPanel({ s }: { s: WorkState }) {
  return <ScannerCard s={s} />;
}

/** Screens 7 & 8: Viva recording (waveform + timer + Pause/Stop + Viva tips) and Viva playback (Recording ready + Play + Delete/Re-record/Use recording). */
export function VivaCard({ w, s }: { w: Work; s: WorkState }) {
  const v = s.viva;
  const isSaved = v.mode === 'saved';
  const isRecording = v.mode === 'recording';
  const isPaused = v.mode === 'paused';
  const isLive = isRecording || isPaused;

  if (isSaved) {
    const dur = Math.max(1, v.seconds || 48);
    const playPct = Math.min(100, Math.round((v.playPos / dur) * 100));
    return (
      <View style={styles.wrap}>
        <View style={styles.vivaPanel}>
          <View style={styles.readyPill}>
            <Text style={styles.readyPillText}>Recording ready</Text>
          </View>

          <View style={styles.waveBox}>
            {WAVE_BARS.map((b, i) => {
              const active = v.playPos > 0 && i / WAVE_BARS.length <= v.playPos / dur;
              return (
                <View
                  key={i}
                  style={[
                    styles.waveBar,
                    { height: 8 + Math.round(b * 40), backgroundColor: active ? TEAL : NAVY },
                  ]}
                />
              );
            })}
          </View>

          <View style={styles.playRow}>
            <Pressable style={styles.playBtn} onPress={v.togglePlay} accessibilityRole="button">
              <Icon name={v.playing ? 'pause' : 'playFill'} size={13} color="#FFFFFF" />
              <Text style={styles.playBtnText}>{v.playing ? 'Pause' : 'Play'}</Text>
            </Pressable>
            <Text style={styles.playClock}>{`${mmss(v.playPos)} / ${mmss(dur)}`}</Text>
            <Pressable onPress={v.toggleMute} accessibilityRole="button" accessibilityLabel={v.muted ? 'Unmute' : 'Mute'} hitSlop={8}>
              <Icon name={v.muted ? 'volumeOff' : 'volume'} size={17} color={INK} />
            </Pressable>
          </View>

          <View style={styles.track}>
            <View style={[styles.trackFill, { width: `${playPct}%` }]} />
          </View>
        </View>

        <View style={styles.savedActions}>
          <Pressable style={styles.outlineBtn} onPress={s.discardRecording} accessibilityRole="button">
            <Icon name="trash" size={14} color={INK} />
            <Text style={styles.outlineBtnText}>Delete</Text>
          </Pressable>
          <Pressable style={styles.outlineBtn} onPress={v.record} accessibilityRole="button">
            <Icon name="mic" size={14} color={INK} />
            <Text style={styles.outlineBtnText}>Re-record</Text>
          </Pressable>
          <Pressable style={styles.useRecBtn} onPress={s.useRecording} accessibilityRole="button">
            <Icon name="check" size={14} color="#FFFFFF" />
            <Text style={styles.useRecBtnText}>Use recording</Text>
          </Pressable>
        </View>

        <View style={styles.hintBox}>
          <Text style={styles.hintText}>Listen once to check your explanation before attaching it.</Text>
        </View>
      </View>
    );
  }

  const pct = Math.min(100, Math.round(((isLive ? v.seconds : 0) / Math.max(1, v.max)) * 100));

  return (
    <View style={styles.wrap}>
      <View style={styles.vivaPanel}>
        <View style={[styles.recPill, !isRecording && styles.recPillIdle]}>
          <View style={[styles.recDot, !isRecording && styles.recDotIdle]} />
          <Text style={[styles.recPillText, !isRecording && styles.recPillTextIdle]}>
            {isRecording ? 'Recording' : isPaused ? 'Paused' : 'Ready to record'}
          </Text>
        </View>

        <Text style={styles.bigTimer}>{mmss(v.seconds)}</Text>
        <Text style={styles.timerSub}>{`of ${mmss(v.max)}`}</Text>

        <View style={styles.waveBox}>
          {WAVE_BARS.map((b, i) => (
            <View
              key={i}
              style={[
                styles.waveBar,
                {
                  height: 8 + Math.round(b * (isRecording ? 42 : 28)),
                  backgroundColor: NAVY,
                  opacity: isLive ? 1 : 0.45,
                },
              ]}
            />
          ))}
        </View>

        <View style={styles.track}>
          <View style={[styles.trackFill, { width: `${pct}%` }]} />
        </View>

        <View style={styles.liveBtns}>
          {isLive ? (
            <>
              <Pressable style={styles.outlineBtn} onPress={v.pause} accessibilityRole="button">
                <Icon name={isPaused ? 'playFill' : 'pause'} size={14} color={INK} />
                <Text style={styles.outlineBtnText}>{isPaused ? 'Resume' : 'Pause'}</Text>
              </Pressable>
              <Pressable style={styles.stopBtn} onPress={v.stop} accessibilityRole="button">
                <Icon name="stop" size={13} color="#FFFFFF" />
                <Text style={styles.stopBtnText}>Stop recording</Text>
              </Pressable>
            </>
          ) : (
            <Pressable style={styles.stopBtn} onPress={v.record} accessibilityRole="button">
              <Icon name="mic" size={14} color="#FFFFFF" />
              <Text style={styles.stopBtnText}>Start recording</Text>
            </Pressable>
          )}
        </View>
      </View>

      <View style={styles.tipsBox}>
        <Text style={styles.tipsHeading}>Viva tips</Text>
        {(w.vivaTips?.length
          ? w.vivaTips
          : [
              'Explain how the perimeter led to your equation. Why does the vertex give the largest area?',
              'Speak clearly and keep your answer under 60 seconds.',
            ]
        ).map((tip, i) => (
          <Text key={i} style={styles.tipLine}>
            {tip}
          </Text>
        ))}
      </View>
    </View>
  );
}

export function VivaPanel({ w, s }: { w: Work; s: WorkState }) {
  return <VivaCard w={w} s={s} />;
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  fill: { width: '100%', height: '100%' },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  heading: { fontSize: 14.5, fontWeight: '700', color: INK },
  autoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 99,
    backgroundColor: TEAL_SOFT,
  },
  autoPillOff: { backgroundColor: '#EEF2F7' },
  autoPillText: { fontSize: 12, fontWeight: '700', color: TEAL_TEXT },
  autoPillTextOff: { color: MUTED },
  viewfinder: {
    height: 224,
    borderRadius: 12,
    backgroundColor: DARK_VIEW,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    position: 'relative',
  },
  scanFrame: {
    width: 176,
    height: 192,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#4FD1B8',
    overflow: 'hidden',
    backgroundColor: '#1A2D4A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyShot: { fontSize: 12, color: '#B4C6DC', textAlign: 'center', paddingHorizontal: 12 },
  capturingBadge: {
    position: 'absolute',
    bottom: 12,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 99,
    backgroundColor: 'rgba(16, 32, 58, 0.85)',
  },
  capturingText: { fontSize: 11.5, fontWeight: '600', color: '#FFFFFF' },
  scanActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  outlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#D6E0EC',
    backgroundColor: '#FFFFFF',
  },
  outlineBtnText: { fontSize: 13, fontWeight: '600', color: INK },
  captureBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 40,
    paddingHorizontal: 20,
    borderRadius: 9,
    backgroundColor: NAVY,
  },
  captureBtnText: { fontSize: 13.5, fontWeight: '700', color: '#FFFFFF' },
  thumbsRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumbsList: { flexDirection: 'row', gap: 8, flexGrow: 0 },
  thumb: { width: 44, height: 54, borderRadius: 7, borderWidth: 1.5, borderColor: BORDER, overflow: 'hidden' },
  thumbActive: { borderColor: NAVY, borderWidth: 2 },
  pagesMeta: { flex: 1, gap: 2 },
  pagesCount: { fontSize: 13, fontWeight: '700', color: INK },
  pagesSub: { fontSize: 12, color: MUTED },
  trashBtn: { width: 34, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  primaryInlineBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 38,
    paddingHorizontal: 16,
    borderRadius: 9,
    backgroundColor: NAVY,
  },
  primaryInlineText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  vivaPanel: {
    padding: 20,
    borderRadius: 12,
    backgroundColor: SOFT_BG,
    alignItems: 'center',
    gap: 12,
  },
  recPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 99,
    backgroundColor: AMBER_SOFT,
  },
  recPillIdle: { backgroundColor: '#E8EEF5' },
  recDot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: '#B8620B' },
  recDotIdle: { backgroundColor: MUTED },
  recPillText: { fontSize: 12, fontWeight: '700', color: AMBER_TEXT },
  recPillTextIdle: { color: BODY },
  readyPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 99,
    backgroundColor: TEAL_SOFT,
  },
  readyPillText: { fontSize: 12, fontWeight: '700', color: TEAL_TEXT },
  bigTimer: { fontSize: 34, fontWeight: '800', color: INK, fontVariant: ['tabular-nums'], letterSpacing: -0.5 },
  timerSub: { fontSize: 12.5, color: MUTED, marginTop: -8 },
  waveBox: {
    width: '100%',
    maxWidth: 360,
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 2,
    marginVertical: 4,
  },
  waveBar: { width: 2.5, borderRadius: 2 },
  track: { width: '100%', height: 4.5, borderRadius: 99, backgroundColor: '#DCE5F0', overflow: 'hidden' },
  trackFill: { height: '100%', borderRadius: 99, backgroundColor: TEAL },
  liveBtns: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  stopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 38,
    paddingHorizontal: 18,
    borderRadius: 9,
    backgroundColor: NAVY,
  },
  stopBtnText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  playRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  playBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 36,
    paddingHorizontal: 16,
    borderRadius: 9,
    backgroundColor: NAVY,
  },
  playBtnText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  playClock: { fontSize: 13.5, fontWeight: '600', color: INK, fontVariant: ['tabular-nums'] },
  savedActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  useRecBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 38,
    paddingHorizontal: 16,
    borderRadius: 9,
    backgroundColor: NAVY,
  },
  useRecBtnText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  tipsBox: { padding: 15, borderRadius: 10, backgroundColor: SOFT_BG, gap: 6 },
  tipsHeading: { fontSize: 13.5, fontWeight: '700', color: INK },
  tipLine: { fontSize: 13, lineHeight: 19, color: BODY },
  hintBox: { padding: 14, borderRadius: 10, backgroundColor: SOFT_BG },
  hintText: { fontSize: 13, lineHeight: 19, color: BODY },
});
