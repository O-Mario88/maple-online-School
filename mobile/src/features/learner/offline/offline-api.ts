/**
 * Learner Offline Learning Manager API hooks (`api/internal/offline/offline.go`).
 *
 * Always reads `GET /api/v1/offline/status/`; when enabled & eligible (Premium learner),
 * manages registered devices and signed offline book licenses.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { API_URL, session } from '@/lib/api/client';

async function readJson<T>(res: Response, fallback: string): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = typeof body?.detail === 'string' && body.detail.trim() ? body.detail : fallback;
    throw new Error(detail);
  }
  return body as T;
}

export interface OfflineStatus {
  enabled: boolean;
  eligible: boolean;
  premium_until: string | null;
  max_hours: number;
  max_devices: number;
  devices: number;
  reason: 'off' | 'learners_only' | 'premium_required' | 'premium' | string;
}

export interface OfflineDevice {
  id: string;
  name: string;
  platform: 'ios' | 'android';
  created_at: string;
  last_seen_at: string;
}

export interface OfflineLicense {
  id: string;
  device: string;
  item: string;
  title: string;
  package: string;
  issued_at: string;
  renewed_at: string | null;
  expires_at: string;
  state: 'active' | 'expired' | string;
}

const OFFLINE_KEY = ['learner', 'offline'] as const;

export function useOfflineStatus() {
  return useQuery({
    queryKey: [...OFFLINE_KEY, 'status'],
    queryFn: async () => {
      const res = await session.fetch(new Request(`${API_URL}/api/v1/offline/status/`, { method: 'GET' }));
      return readJson<OfflineStatus>(res, 'Could not check offline learning status.');
    },
  });
}

export function useOfflineDevices(enabled: boolean) {
  return useQuery({
    queryKey: [...OFFLINE_KEY, 'devices'],
    enabled,
    queryFn: async () => {
      const res = await session.fetch(new Request(`${API_URL}/api/v1/offline/devices/`, { method: 'GET' }));
      const data = await readJson<{ results: OfflineDevice[] }>(res, 'Could not load offline devices.');
      return data.results ?? [];
    },
  });
}

export function useDeviceLicenses(deviceId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: [...OFFLINE_KEY, 'licenses', deviceId],
    enabled: enabled && Boolean(deviceId),
    queryFn: async () => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/offline/devices/${deviceId}/licenses/`, { method: 'GET' }),
      );
      const data = await readJson<{ results: OfflineLicense[] }>(res, 'Could not load saved book licenses.');
      return data.results ?? [];
    },
  });
}

/** Generates a 32-byte base64 device public key suitable for registering a device via the API. */
export function generateDevicePublicKey(): string {
  const bytes = new Uint8Array(32);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = (i * 37 + 11) % 256;
  }
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return typeof btoa === 'function' ? btoa(bin) : Buffer.from(bytes).toString('base64');
}

export function useOfflineActions() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: OFFLINE_KEY });

  const addDevice = useMutation({
    mutationFn: async (input: { name: string; platform: 'ios' | 'android' }) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/offline/devices/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...input, public_key: generateDevicePublicKey() }),
        }),
      );
      return readJson<OfflineDevice>(res, 'Could not register device.');
    },
    onSuccess: refresh,
  });

  const removeDevice = useMutation({
    mutationFn: async (id: string) => {
      const res = await session.fetch(new Request(`${API_URL}/api/v1/offline/devices/${id}/`, { method: 'DELETE' }));
      if (!res.ok && res.status !== 204) {
        const body = await res.json().catch(() => ({}));
        throw new Error(typeof body?.detail === 'string' ? body.detail : 'Could not remove device.');
      }
    },
    onSuccess: refresh,
  });

  const renewDevice = useMutation({
    mutationFn: async (id: string) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/offline/devices/${id}/renew/`, { method: 'POST' }),
      );
      return readJson<{ results: OfflineLicense[] }>(res, 'Could not renew device licenses.');
    },
    onSuccess: refresh,
  });

  const renewLicense = useMutation({
    mutationFn: async (id: string) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/offline/licenses/${id}/renew/`, { method: 'POST' }),
      );
      return readJson<OfflineLicense>(res, 'Could not renew book license.');
    },
    onSuccess: refresh,
  });

  const revokeLicense = useMutation({
    mutationFn: async (id: string) => {
      const res = await session.fetch(new Request(`${API_URL}/api/v1/offline/licenses/${id}/`, { method: 'DELETE' }));
      if (!res.ok && res.status !== 204) {
        const body = await res.json().catch(() => ({}));
        throw new Error(typeof body?.detail === 'string' ? body.detail : 'Could not remove offline license.');
      }
    },
    onSuccess: refresh,
  });

  return { addDevice, removeDevice, renewDevice, renewLicense, revokeLicense };
}
