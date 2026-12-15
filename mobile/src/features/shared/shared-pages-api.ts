import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { API_URL, session } from '@/lib/api/client';

export interface ApiCheckoutOrder {
  id: number;
  receipt_ref: string;
  item: string;
  seller: string;
  price_ugx: number;
  wallet_applied_ugx: number;
  due_ugx: number;
  payment_method: string;
  phone_number: string;
  status: string;
  created_at: string;
}

export interface ApiSharedCheckoutResponse {
  item: string;
  seller: string;
  price_ugx: number;
  wallet_ugx: number;
  methods: string[];
  guarantee: string;
  orders: ApiCheckoutOrder[];
}

export interface ApiConcernReport {
  id: number;
  kind: string;
  description: string;
  attach_screen: boolean;
  screen_path: string;
  status: string;
  created_at: string;
}

export interface ApiSharedConcernsResponse {
  kinds: string[];
  promise: string;
  helpline: string;
  reports: ApiConcernReport[];
}

export interface ApiClassroomChatMessage {
  id: number;
  sender_name: string;
  body: string;
  created_at: string;
}

export interface ApiSharedClassroomResponse {
  slug: string;
  room: Record<string, unknown>;
  live_messages: ApiClassroomChatMessage[];
}

const CHECKOUT_KEY = ['shared', 'checkout'] as const;
const CONCERNS_KEY = ['shared', 'concerns'] as const;
const classroomKey = (slug: string) => ['shared', 'classroom', slug] as const;

async function authFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
  };
  const res = await session.fetch(new Request(`${API_URL}${path}`, { ...init, headers }));
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const err = (await res.json()) as { detail?: string };
      if (err?.detail) msg = err.detail;
    } catch {
      // ignore non-json error body
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

async function publicFetch<T>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const err = (await res.json()) as { detail?: string };
      if (err?.detail) msg = err.detail;
    } catch {
      // ignore non-json error body
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export function resolveSharedAssets<T>(value: T, apiUrl: string): T {
  const base = apiUrl.replace(/\/+$/, '');
  const walk = (node: unknown): unknown => {
    if (typeof node === 'string') {
      if (node.startsWith('/api/v1/site/assets/')) {
        return { uri: `${base}${node}` };
      }
      return node;
    }
    if (Array.isArray(node)) return node.map(walk);
    if (node !== null && typeof node === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        out[k] = walk(v);
      }
      return out;
    }
    return node;
  };
  return walk(value) as T;
}

export function useSharedCheckout() {
  return useQuery<ApiSharedCheckoutResponse>({
    queryKey: CHECKOUT_KEY,
    queryFn: () => authFetch<ApiSharedCheckoutResponse>('/api/v1/shared/checkout/'),
  });
}

export function usePaySharedCheckout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      item: string;
      seller: string;
      price_ugx: number;
      use_wallet: boolean;
      payment_method: string;
      phone_number: string;
    }) =>
      authFetch<ApiCheckoutOrder>('/api/v1/shared/checkout/pay/', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: CHECKOUT_KEY });
    },
  });
}

export function useSharedConcerns() {
  return useQuery<ApiSharedConcernsResponse>({
    queryKey: CONCERNS_KEY,
    queryFn: () => authFetch<ApiSharedConcernsResponse>('/api/v1/shared/concerns/'),
  });
}

export function useSubmitSharedConcern() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { kind: string; description: string; attach_screen: boolean; screen_path: string }) =>
      authFetch<ApiConcernReport>('/api/v1/shared/concerns/', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: CONCERNS_KEY });
    },
  });
}

export function useSharedClassroom(slug: string) {
  return useQuery<ApiSharedClassroomResponse>({
    queryKey: classroomKey(slug),
    queryFn: () => publicFetch<ApiSharedClassroomResponse>(`/api/v1/shared/classroom/${encodeURIComponent(slug || 'fractions-live')}/`),
  });
}

export function usePostClassroomChat(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: string) =>
      authFetch<ApiClassroomChatMessage>(`/api/v1/shared/classroom/${encodeURIComponent(slug)}/chat/`, {
        method: 'POST',
        body: JSON.stringify({ body }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: classroomKey(slug) });
    },
  });
}
