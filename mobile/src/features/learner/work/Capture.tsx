import { Image } from '@/components/picture';
import { createElement, useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { mmss, waveform } from '@/lib/feedback';

import type { Work, WorkState } from './useWork';

const NAVY = '#2A4A73';
const DARK_VIEW = '#10203A';
const INK = '#13233A';
const BODY = '#4A5E75';
const MUTED = '#667B94';
const BORDER = '#DCE5F0';
const SOFT_BG = '#F4F8FC';
const GREEN = '#237A48';
const GREEN_SOFT = '#DEF3E5';
const GREEN_TEXT = '#1B6B3B';
const AMBER_SOFT = '#FDECC8';
const AMBER_TEXT = '#9A5410';
const RED_SOFT = '#FDECEC';
const RED_TEXT = '#B83232';

const BASE_BARS = waveform(40);

const SCAN_INPUT_ID = 'maple-assignment-scan-input';
const SCAN_VIDEO_ID = 'maple-assignment-scan-video';
const VIVA_INPUT_ID = 'maple-assignment-viva-input';

/** Real Camera Scanner: Live WebRTC camera viewfinder + canvas JPEG capture + Gallery/Camera OS file upload. */
export function ScannerCard({ s }: { s: WorkState }) {
  const isWeb = Platform.OS === 'web';
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (typeof document !== 'undefined') {
      const vid = document.getElementById(SCAN_VIDEO_ID) as HTMLVideoElement | null;
      if (vid) vid.srcObject = null;
    }
    setCameraOpen(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const triggerScanPicker = () => {
    if (typeof document !== 'undefined') {
      (document.getElementById(SCAN_INPUT_ID) as HTMLInputElement | null)?.click();
    }
  };

  const openCamera = async () => {
    setCameraError(null);
    if (!isWeb || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('Live camera is not available in this browser. Use "Upload photo" to pick or take a photo.');
      triggerScanPicker();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        const vid = typeof document !== 'undefined' ? (document.getElementById(SCAN_VIDEO_ID) as HTMLVideoElement | null) : null;
        if (vid) {
          vid.srcObject = stream;
          void vid.play().catch(() => {});
        }
      }, 60);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Camera permission was denied.';
      setCameraError(`Could not open live camera (${msg}). You can still upload a photo from your device.`);
    }
  };

  const captureFromCamera = async () => {
    const v = typeof document !== 'undefined' ? (document.getElementById(SCAN_VIDEO_ID) as HTMLVideoElement | null) : null;
    if (!v || capturing) return;
    if (s.scanPages.length >= s.maxPages) {
      s.toast(`You can attach up to ${s.maxPages} scanned pages`);
      return;
    }
    setCapturing(true);
    try {
      const w = v.videoWidth || 1024;
      const h = v.videoHeight || 768;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.drawImage(v, 0, 0, w, h);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
      if (blob) {
        const fname = `handwritten-scan-${s.scanPages.length + 1}.jpg`;
        await s.uploadRealFile(blob, fname, 'scan');
        stopCamera();
      }
    } finally {
      setCapturing(false);
    }
  };

  const onGalleryFile = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    for (let i = 0; i < files.length; i++) {
      if (s.scanPages.length + i >= s.maxPages) {
        s.toast(`Maximum ${s.maxPages} pages reached`);
        break;
      }
      const f = files[i];
      await s.uploadRealFile(f, f.name || `scan-page-${s.scanPages.length + i + 1}.jpg`, 'scan');
    }
  };

  const page = s.scanPages[s.currentScan];

  return (
    <View style={styles.wrap}>
      <View style={styles.headRow}>
        <Text style={styles.heading}>Scan handwritten work</Text>
        <Pressable
          style={[styles.autoPill, !s.autoScan && styles.autoPillOff]}
          onPress={() => s.setAutoScan(!s.autoScan)}
          accessibilityRole="switch"
          accessibilityState={{ checked: s.autoScan }}
          accessibilityLabel="Auto scan">
          <Icon name="check" size={12} color={s.autoScan ? GREEN_TEXT : MUTED} />
          <Text style={[styles.autoPillText, !s.autoScan && styles.autoPillTextOff]}>
            {s.autoScan ? 'Auto scan on' : 'Auto scan off'}
          </Text>
        </Pressable>
      </View>

      {cameraError ? (
        <View style={styles.errorBox}>
          <Icon name="alert" size={14} color={RED_TEXT} />
          <Text style={styles.errorText}>{cameraError}</Text>
        </View>
      ) : null}

      <View style={styles.viewfinder}>
        {cameraOpen && isWeb ? (
          <View style={styles.liveVideoFrame}>
            {createElement('video', {
              id: SCAN_VIDEO_ID,
              autoPlay: true,
              playsInline: true,
              muted: true,
              style: { width: '100%', height: '100%', objectFit: 'cover', borderRadius: 10 },
            })}
          </View>
        ) : (
          <View style={styles.scanFrame}>
            {page ? (
              <Image
                source={page.source}
                style={styles.fill}
                contentFit="cover"
                accessibilityLabel={page.label}
              />
            ) : (
              <Text style={styles.emptyShot}>Open camera or upload a photo of your written workings</Text>
            )}
          </View>
        )}
      </View>

      {isWeb
        ? createElement('input', {
            id: SCAN_INPUT_ID,
            type: 'file',
            accept: 'image/*',
            capture: 'environment',
            multiple: true,
            style: { display: 'none' },
            'aria-label': 'Upload handwritten scan photo',
            onChange: (e: { target: HTMLInputElement }) => {
              const list = e.target.files;
              void onGalleryFile(list);
              e.target.value = '';
            },
          })
        : null}

      <View style={styles.scanActions}>
        <Pressable
          style={styles.outlineBtn}
          onPress={() => (isWeb ? triggerScanPicker() : s.toast('Select a photo from your device gallery'))}
          disabled={s.uploading}
          accessibilityRole="button">
          <Icon name="gallery" size={15} color={INK} />
          <Text style={styles.outlineBtnText}>Upload photo</Text>
        </Pressable>

        {cameraOpen ? (
          <>
            <Pressable
              style={styles.captureBtn}
              onPress={() => void captureFromCamera()}
              disabled={capturing || s.uploading}
              accessibilityRole="button">
              <Icon name="camera" size={15} color="#FFFFFF" />
              <Text style={styles.captureBtnText}>{capturing || s.uploading ? 'Saving…' : 'Capture photo'}</Text>
            </Pressable>
            <Pressable style={styles.outlineBtn} onPress={stopCamera} accessibilityRole="button">
              <Text style={styles.outlineBtnText}>Close camera</Text>
            </Pressable>
          </>
        ) : (
          <Pressable
            style={styles.captureBtn}
            onPress={() => void openCamera()}
            disabled={s.uploading}
            accessibilityRole="button">
            <Icon name="camera" size={15} color="#FFFFFF" />
            <Text style={styles.captureBtnText}>Open live camera</Text>
          </Pressable>
        )}
      </View>

      <View style={styles.thumbsRow}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbsList}>
          {s.scanPages.map((p, i) => (
            <Pressable
              key={p.id}
              style={[styles.thumb, i === s.currentScan && styles.thumbActive]}
              onPress={() => s.setCurrentScan(i)}
              accessibilityRole="button"
              accessibilityState={{ selected: i === s.currentScan }}
              accessibilityLabel={`Page ${i + 1}`}>
              <Image decorative source={p.source} style={styles.fill} contentFit="cover" />
            </Pressable>
          ))}
        </ScrollView>
        <View style={styles.pagesMeta}>
          <Text style={styles.pagesCount}>{`${s.scanPages.length} of ${s.maxPages} pages`}</Text>
          <Text style={styles.pagesSub}>
            {page ? `${page.label} selected` : 'No pages scanned yet'}
          </Text>
        </View>
        <Pressable
          style={styles.trashBtn}
          onPress={() => void s.removeScanPage(s.currentScan)}
          disabled={s.scanPages.length === 0}
          accessibilityRole="button"
          accessibilityLabel="Remove selected scan">
          <Icon name="trash" size={16} color={BODY} />
        </Pressable>
      </View>
    </View>
  );
}

/** Real Voice Note Recorder: WebRTC microphone MediaRecorder + live Web Audio waveform + real audio playback + Postgres upload. */
export function VivaCard({ w, s }: { w: Work; s: WorkState }) {
  const isWeb = Platform.OS === 'web';
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const [mode, setMode] = useState<'idle' | 'recording' | 'paused' | 'ready'>(() => (s.voiceSeconds > 0 ? 'ready' : 'idle'));
  const [seconds, setSeconds] = useState(s.voiceSeconds);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [localUrl, setLocalUrl] = useState<string | null>(s.voiceUrl);
  const [playing, setPlaying] = useState(false);
  const [playPos, setPlayPos] = useState(0);
  const [muted, setMuted] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [liveLevel, setLiveLevel] = useState(0.35);

  const activeUrl = localUrl || s.voiceUrl;
  const effectiveMode = mode === 'idle' && Boolean(s.voiceUrl) && s.voiceSeconds > 0 ? 'ready' : mode;
  const effectiveSeconds = seconds > 0 ? seconds : s.voiceSeconds;

  const cleanupMic = useCallback(() => {
    if (rafRef.current != null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const stopRecording = useCallback(() => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    } else {
      cleanupMic();
      setMode('ready');
    }
  }, [cleanupMic]);

  useEffect(() => {
    if (mode !== 'recording') return;
    const id = setInterval(() => {
      setSeconds((prev) => {
        if (prev + 1 >= s.vivaMax) {
          stopRecording();
          return s.vivaMax;
        }
        return prev + 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [mode, s.vivaMax, stopRecording]);

  useEffect(
    () => () => {
      cleanupMic();
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current = null;
      }
    },
    [cleanupMic],
  );

  const startRecording = async () => {
    setMicError(null);
    if (!isWeb || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setMicError('Microphone recording is not supported in this browser. You can upload an audio file instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      // Set up real Web Audio analyser for live waveform amplitude
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        source.connect(analyser);
        audioCtxRef.current = ctx;
        analyserRef.current = analyser;
        const data = new Uint8Array(analyser.frequencyBinCount);
        const sample = () => {
          if (!analyserRef.current) return;
          analyserRef.current.getByteTimeDomainData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += Math.abs(data[i] - 128);
          setLiveLevel(Math.min(1, Math.max(0.15, sum / data.length / 28)));
          rafRef.current = requestAnimationFrame(sample);
        };
        rafRef.current = requestAnimationFrame(sample);
      }

      const mime = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
        setRecordedBlob(blob);
        const url = URL.createObjectURL(blob);
        setLocalUrl(url);
        cleanupMic();
        setMode('ready');
      };
      recorderRef.current = rec;
      rec.start(250);
      setSeconds(0);
      setPlayPos(0);
      setPlaying(false);
      setMode('recording');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Microphone permission was denied.';
      setMicError(`Could not access microphone (${msg}). Use "Upload audio" to attach a voice note file.`);
    }
  };

  const togglePause = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (mode === 'recording' && rec.state === 'recording') {
      rec.pause();
      setMode('paused');
    } else if (mode === 'paused' && rec.state === 'paused') {
      rec.resume();
      setMode('recording');
    }
  };

  const togglePlayback = () => {
    if (!isWeb) return;
    if (!activeUrl) {
      s.toast('Record or upload a voice note first');
      return;
    }
    if (!audioElRef.current || audioElRef.current.src !== activeUrl) {
      if (audioElRef.current) audioElRef.current.pause();
      const el = new Audio(activeUrl);
      el.muted = muted;
      el.ontimeupdate = () => setPlayPos(Math.floor(el.currentTime));
      el.onended = () => {
        setPlaying(false);
        setPlayPos(0);
      };
      audioElRef.current = el;
    }
    const el = audioElRef.current;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      void el.play().then(() => setPlaying(true)).catch(() => s.toast('Tap again to play audio'));
    }
  };

  const toggleMute = () => {
    setMuted((m) => {
      if (audioElRef.current) audioElRef.current.muted = !m;
      return !m;
    });
  };

  const saveRecordedVoice = async () => {
    if (!recordedBlob) {
      s.toast('Voice note is already saved');
      return;
    }
    const ext = recordedBlob.type.includes('mp4') ? 'm4a' : 'webm';
    await s.uploadRealFile(recordedBlob, `viva-explanation.${ext}`, 'voice', Math.max(1, seconds));
    setRecordedBlob(null);
  };

  const onAudioFile = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const f = files[0];
    const url = URL.createObjectURL(f);
    setLocalUrl(url);
    setRecordedBlob(null);
    let dur = 30;
    try {
      const probe = new Audio(url);
      await new Promise<void>((resolve) => {
        probe.onloadedmetadata = () => {
          if (Number.isFinite(probe.duration) && probe.duration > 0) dur = Math.max(1, Math.round(probe.duration));
          resolve();
        };
        probe.onerror = () => resolve();
      });
    } catch {
      // ignore
    }
    setSeconds(dur);
    setMode('ready');
    await s.uploadRealFile(f, f.name || 'viva-voice-note.m4a', 'voice', dur);
  };

  const deleteRecording = async () => {
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
    }
    setPlaying(false);
    setPlayPos(0);
    setRecordedBlob(null);
    setLocalUrl(null);
    setSeconds(0);
    setMode('idle');
    await s.discardVoice();
  };

  const isLive = effectiveMode === 'recording' || effectiveMode === 'paused';
  const dur = Math.max(1, effectiveSeconds || 1);
  const progressPct =
    effectiveMode === 'ready'
      ? Math.min(100, Math.round((playPos / dur) * 100))
      : Math.min(100, Math.round((effectiveSeconds / Math.max(1, s.vivaMax)) * 100));

  const triggerAudioPicker = () => {
    if (typeof document !== 'undefined') {
      (document.getElementById(VIVA_INPUT_ID) as HTMLInputElement | null)?.click();
    }
  };

  return (
    <View style={styles.wrap}>
      {micError ? (
        <View style={styles.errorBox}>
          <Icon name="alert" size={14} color={RED_TEXT} />
          <Text style={styles.errorText}>{micError}</Text>
        </View>
      ) : null}

      {isWeb
        ? createElement('input', {
            id: VIVA_INPUT_ID,
            type: 'file',
            accept: 'audio/*',
            style: { display: 'none' },
            'aria-label': 'Upload voice note audio file',
            onChange: (e: { target: HTMLInputElement }) => {
              const list = e.target.files;
              void onAudioFile(list);
              e.target.value = '';
            },
          })
        : null}

      <View style={styles.vivaPanel}>
        <View style={[styles.recPill, effectiveMode === 'ready' ? styles.readyPill : effectiveMode === 'recording' ? styles.recPillLive : styles.recPillIdle]}>
          <View style={[styles.recDot, effectiveMode === 'ready' ? styles.readyDot : effectiveMode === 'recording' ? styles.recDotLive : styles.recDotIdle]} />
          <Text style={[styles.recPillText, effectiveMode === 'ready' ? styles.readyPillText : effectiveMode === 'recording' ? styles.recPillTextLive : styles.recPillTextIdle]}>
            {effectiveMode === 'recording' ? 'Recording voice note' : effectiveMode === 'paused' ? 'Paused' : effectiveMode === 'ready' ? (s.vivaAttached && !recordedBlob ? 'Voice note saved' : 'Recording ready') : 'Ready to record'}
          </Text>
        </View>

        {effectiveMode !== 'ready' ? (
          <>
            <Text style={styles.bigTimer}>{mmss(effectiveSeconds)}</Text>
            <Text style={styles.timerSub}>{`of ${mmss(s.vivaMax)}`}</Text>
          </>
        ) : null}

        <View style={styles.waveBox}>
          {BASE_BARS.map((b, i) => {
            const scale = mode === 'recording' ? 0.5 + liveLevel * 0.9 : 0.85;
            const played = mode === 'ready' && playPos > 0 && i / BASE_BARS.length <= playPos / dur;
            return (
              <View
                key={i}
                style={[
                  styles.waveBar,
                  {
                    height: Math.max(6, Math.round((8 + b * 36) * scale)),
                    backgroundColor: played ? GREEN : NAVY,
                    opacity: mode === 'idle' ? 0.35 : 1,
                  },
                ]}
              />
            );
          })}
        </View>

        {mode === 'ready' ? (
          <View style={styles.playRow}>
            <Pressable style={styles.playBtn} onPress={togglePlayback} accessibilityRole="button">
              <Icon name={playing ? 'pause' : 'playFill'} size={13} color="#FFFFFF" />
              <Text style={styles.playBtnText}>{playing ? 'Pause' : 'Play voice note'}</Text>
            </Pressable>
            <Text style={styles.playClock}>{`${mmss(playPos)} / ${mmss(seconds || s.voiceSeconds)}`}</Text>
            <Pressable onPress={toggleMute} accessibilityRole="button" accessibilityLabel={muted ? 'Unmute' : 'Mute'} hitSlop={8}>
              <Icon name={muted ? 'volumeOff' : 'volume'} size={17} color={INK} />
            </Pressable>
          </View>
        ) : null}

        <View style={styles.track}>
          <View style={[styles.trackFill, { width: `${progressPct}%` }]} />
        </View>

        <View style={styles.liveBtns}>
          {isLive ? (
            <>
              <Pressable style={styles.outlineBtn} onPress={togglePause} accessibilityRole="button">
                <Icon name={mode === 'paused' ? 'playFill' : 'pause'} size={14} color={INK} />
                <Text style={styles.outlineBtnText}>{mode === 'paused' ? 'Resume' : 'Pause'}</Text>
              </Pressable>
              <Pressable style={styles.stopBtn} onPress={stopRecording} accessibilityRole="button">
                <Icon name="stop" size={13} color="#FFFFFF" />
                <Text style={styles.stopBtnText}>Stop recording</Text>
              </Pressable>
            </>
          ) : effectiveMode === 'ready' ? (
            <>
              <Pressable style={styles.outlineBtn} onPress={() => void deleteRecording()} accessibilityRole="button">
                <Icon name="trash" size={14} color={INK} />
                <Text style={styles.outlineBtnText}>Delete</Text>
              </Pressable>
              <Pressable style={styles.outlineBtn} onPress={() => void startRecording()} accessibilityRole="button">
                <Icon name="mic" size={14} color={INK} />
                <Text style={styles.outlineBtnText}>Re-record</Text>
              </Pressable>
              {recordedBlob ? (
                <Pressable
                  style={styles.saveRecBtn}
                  onPress={() => void saveRecordedVoice()}
                  disabled={s.uploading}
                  accessibilityRole="button">
                  <Icon name="check" size={14} color="#FFFFFF" />
                  <Text style={styles.stopBtnText}>{s.uploading ? 'Uploading…' : 'Save voice note'}</Text>
                </Pressable>
              ) : null}
            </>
          ) : (
            <>
              <Pressable style={styles.stopBtn} onPress={() => void startRecording()} accessibilityRole="button">
                <Icon name="mic" size={14} color="#FFFFFF" />
                <Text style={styles.stopBtnText}>Start recording</Text>
              </Pressable>
              <Pressable
                style={styles.outlineBtn}
                onPress={() => (isWeb ? triggerAudioPicker() : s.toast('Select an audio file to attach'))}
                disabled={s.uploading}
                accessibilityRole="button">
                <Icon name="upload" size={14} color={INK} />
                <Text style={styles.outlineBtnText}>Upload audio</Text>
              </Pressable>
            </>
          )}
        </View>
      </View>

      <View style={styles.tipsBox}>
        <Text style={styles.tipsHeading}>Viva voice note tips</Text>
        {(w.vivaTips ?? []).map((tip, i) => (
          <Text key={i} style={styles.tipLine}>{`• ${tip}`}</Text>
        ))}
      </View>
    </View>
  );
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
    backgroundColor: GREEN_SOFT,
  },
  autoPillOff: { backgroundColor: '#EEF2F7' },
  autoPillText: { fontSize: 12, fontWeight: '700', color: GREEN_TEXT },
  autoPillTextOff: { color: MUTED },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 8,
    backgroundColor: RED_SOFT,
  },
  errorText: { flex: 1, fontSize: 12, color: RED_TEXT, lineHeight: 17 },
  viewfinder: {
    height: 230,
    borderRadius: 12,
    backgroundColor: DARK_VIEW,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 14,
    overflow: 'hidden',
  },
  liveVideoFrame: { width: '100%', height: '100%', borderRadius: 10, overflow: 'hidden', borderWidth: 2, borderColor: '#4FD1B8' },
  scanFrame: {
    width: 184,
    height: 196,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#4FD1B8',
    overflow: 'hidden',
    backgroundColor: '#1A2D4A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyShot: { fontSize: 12, color: '#B4C6DC', textAlign: 'center', paddingHorizontal: 12 },
  scanActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 },
  outlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD7E6',
    backgroundColor: '#FFFFFF',
  },
  outlineBtnText: { fontSize: 13, fontWeight: '600', color: INK },
  captureBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 38,
    paddingHorizontal: 18,
    borderRadius: 8,
    backgroundColor: NAVY,
  },
  captureBtnText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  thumbsRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumbsList: { flexDirection: 'row', gap: 8, flexGrow: 0 },
  thumb: { width: 46, height: 54, borderRadius: 7, borderWidth: 1.5, borderColor: BORDER, overflow: 'hidden' },
  thumbActive: { borderColor: NAVY, borderWidth: 2 },
  pagesMeta: { flex: 1, gap: 2 },
  pagesCount: { fontSize: 13, fontWeight: '700', color: INK },
  pagesSub: { fontSize: 12, color: MUTED },
  trashBtn: { width: 34, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  vivaPanel: {
    padding: 20,
    borderRadius: 12,
    backgroundColor: SOFT_BG,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: 'center',
    gap: 12,
  },
  recPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 99 },
  recPillLive: { backgroundColor: AMBER_SOFT },
  recPillIdle: { backgroundColor: '#E8EEF5' },
  readyPill: { backgroundColor: GREEN_SOFT },
  recDot: { width: 7, height: 7, borderRadius: 3.5 },
  recDotLive: { backgroundColor: '#C53030' },
  recDotIdle: { backgroundColor: MUTED },
  readyDot: { backgroundColor: GREEN },
  recPillText: { fontSize: 12, fontWeight: '700' },
  recPillTextLive: { color: AMBER_TEXT },
  recPillTextIdle: { color: BODY },
  readyPillText: { color: GREEN_TEXT },
  bigTimer: { fontSize: 32, fontWeight: '800', color: INK, fontVariant: ['tabular-nums'], letterSpacing: -0.5 },
  timerSub: { fontSize: 12.5, color: MUTED, marginTop: -8 },
  waveBox: {
    width: '100%',
    maxWidth: 360,
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 2,
    marginVertical: 4,
  },
  waveBar: { width: 2.5, borderRadius: 2 },
  track: { width: '100%', height: 5, borderRadius: 99, backgroundColor: '#DCE5F0', overflow: 'hidden' },
  trackFill: { height: '100%', borderRadius: 99, backgroundColor: GREEN },
  liveBtns: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 10, marginTop: 4 },
  stopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 38,
    paddingHorizontal: 18,
    borderRadius: 8,
    backgroundColor: NAVY,
  },
  saveRecBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 38,
    paddingHorizontal: 18,
    borderRadius: 8,
    backgroundColor: GREEN,
  },
  stopBtnText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  playRow: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  playBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 36,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: NAVY,
  },
  playBtnText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  playClock: { fontSize: 13.5, fontWeight: '600', color: INK, fontVariant: ['tabular-nums'] },
  tipsBox: { padding: 14, borderRadius: 10, backgroundColor: SOFT_BG, borderWidth: 1, borderColor: BORDER, gap: 6 },
  tipsHeading: { fontSize: 13.5, fontWeight: '700', color: INK },
  tipLine: { fontSize: 12.5, lineHeight: 18.5, color: BODY },
});
