/**
 * School admin › QR Scanner in real builds: the design's own full-screen scanner on the Go API. The camera reads
 * signed QR badges; each scan is judged and recorded by the API, which marks the register and tells the family. With
 * no connection (or when staff choose to work offline) scans are kept on the device and sent on Sync Now; the API
 * counts each once. Manual Check-in finds a learner or teacher and records why they had no badge.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useCameraPermissions } from 'expo-camera';
import { useEffect, useMemo, useRef, useState } from 'react';

import { EmptyState, Loading, Screen } from '@/components/ui';
import { ManualCheckIn } from '@/features/school/admin/ManualCheckIn';
import { type ScannerData, type ScannerLive, ScannerScreen } from '@/features/school/admin/Scanner';
import type { ScanLog } from '@/features/school/admin/scanState';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { type SchoolRef, staffSchools } from '@/lib/roles';
import { useScannerDay, useScanPeople } from '@/lib/school/queries';
import { loadQueue, saveQueue } from '@/lib/school/scan-store';
import { sendScan } from '@/lib/school/scanner-api';
import { emptyQueue, enqueue, lessonLine, modeKey, newClientKey, outcomeLog, type QueuedScan, queuedLog, recentLog, settle } from '@/lib/school/scanner-design';
import { toast } from '@/lib/toast';
import type { ScanMode } from '@/mock/school-admin';

const TITLE = 'QR Scanner';
/** How many of this session's scans the log keeps. */
const SESSION_ROWS = 12;
const MODES: readonly ScanMode[] = ['Gate Entry', 'Gate Exit', 'Lesson Check'];
const DATA: ScannerData = { attendance: { modes: MODES, scanQueue: [], lessonNow: { cls: '', subject: '', teacher: '', room: '', due: '' } } };

function cameraHint(camera: ReturnType<typeof useCameraPermissions>[0]): string {
  if (camera?.granted) return 'Point the camera at a QR badge';
  if (camera && !camera.canAskAgain) return 'Allow the camera in this device’s settings to scan badges';
  return 'Point at a badge · tap the frame to allow the camera';
}

function SchoolScanner({ school }: { school: SchoolRef }) {
  const day = useScannerDay(school.id);
  const [camera] = useCameraPermissions();
  const client = useQueryClient();
  const [queue, setQueue] = useState<readonly QueuedScan[]>(() => loadQueue(school.id) ?? emptyQueue);
  const [offline, setOffline] = useState(() => queue.length > 0);
  const [session, setSession] = useState<readonly ScanLog[]>([]);
  /** When this session's counted scans happened, so the API's list of today's scans doesn't show them twice. */
  const [stamps, setStamps] = useState<readonly number[]>([]);
  const [manualOpen, setManualOpen] = useState(false);
  const [query, setQuery] = useState('');
  const people = useScanPeople(school.id, manualOpen ? query : '');
  const lastCode = useRef<{ code: string; mode: ScanMode } | null>(null);
  const syncing = useRef(false);

  useEffect(() => saveQueue(school.id, queue), [school.id, queue]);

  const refresh = () => void client.invalidateQueries({ queryKey: ['school', school.id, 'scanner'] });

  const answered = (outcome: Parameters<typeof outcomeLog>[0], key: string) => {
    setSession((s) => [outcomeLog(outcome, key, API_URL), ...s].slice(0, SESSION_ROWS));
    if (!outcome.duplicate) setStamps((t) => [...t, Date.parse(outcome.scanned_at)]);
  };

  const keep = (scan: QueuedScan) => setQueue((q) => enqueue(q, scan));

  const submit = async (scan: QueuedScan) => {
    if (offline) {
      keep(scan);
      return;
    }
    const sent = await sendScan(school.id, scan);
    if (sent.kind === 'answered') {
      answered(sent.outcome, scan.client_key);
      refresh();
    } else if (sent.kind === 'offline') {
      setOffline(true);
      keep(scan);
      toast('No connection. The scan is saved on this device and is sent when you sync.');
    } else {
      toast(sent.message);
    }
  };

  const sync = async () => {
    if (syncing.current) return;
    syncing.current = true;
    const sent: string[] = [];
    let reached = true;
    for (const scan of queue) {
      const r = await sendScan(school.id, scan);
      if (r.kind === 'offline') {
        reached = false;
        break;
      }
      sent.push(scan.client_key);
      if (r.kind === 'answered') answered(r.outcome, scan.client_key);
    }
    syncing.current = false;
    setQueue((q) => settle(q, sent));
    setOffline(!reached);
    refresh();
    if (!reached) toast(`Still no connection. ${queue.length - sent.length} scans are waiting on this device.`);
    else toast(sent.length ? `${sent.length} offline scans sent. Each is counted once.` : 'Everything is already synced.');
  };

  const scanAt = (mode: ScanMode) => ({ client_key: newClientKey(), mode: modeKey(mode), scanned_at: new Date().toISOString() });

  const pendingLog = queuedLog(queue);
  const earlier = recentLog((day.data?.recent ?? []).filter((r) => !stamps.includes(Date.parse(r.scanned_at))));
  const log = [...pendingLog, ...session, ...earlier];
  const live: ScannerLive = {
    school: day.data?.school ?? school.name,
    lesson: day.isError ? 'Couldn’t load today’s lessons' : day.data ? lessonLine(day.data.lesson) : 'Loading the timetable…',
    counts: day.data?.today ?? { ok: 0, late: 0, denied: 0 },
    log,
    last: pendingLog[0] ?? session[0] ?? null,
    offline,
    pending: queue.length,
    toggleOffline: () => (offline ? void sync() : setOffline(true)),
    sync: () => void sync(),
    cameraHint: cameraHint(camera),
    onCode: (code, mode) => {
      lastCode.current = { code, mode };
      void submit({ ...scanAt(mode), code });
    },
    rescan: () => {
      const l = lastCode.current;
      if (l) void submit({ ...scanAt(l.mode), code: l.code });
    },
    openManual: () => setManualOpen(true),
    manual: manualOpen
      ? (mode) => (
          <ManualCheckIn
            query={query}
            onQuery={setQuery}
            people={people.data ?? []}
            searching={people.isFetching}
            onClose={() => setManualOpen(false)}
            onCheckIn={(p, reason) => {
              setManualOpen(false);
              setQuery('');
              void submit({ ...scanAt(mode), person: p.id, reason, name: p.name });
            }}
          />
        )
      : null,
  };
  return <ScannerScreen a={DATA} live={live} />;
}

/** Real builds: the QR Scanner for the school the person works at. */
export function LiveScanner() {
  const me = useMe();
  const schools = useMemo(() => (me.data ? staffSchools(me.data.memberships) : []), [me.data]);
  const school = schools[0];
  if (me.data && !school) {
    return (
      <Screen title={TITLE}>
        <EmptyState icon="qr" title="For school staff" body="Your school's staff scan QR badges here at the gate and in lessons." />
      </Screen>
    );
  }
  return school ? <SchoolScanner key={school.id} school={school} /> : <Loading label="Loading your schools" />;
}
