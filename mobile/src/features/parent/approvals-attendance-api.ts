import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { API_URL, session } from '@/lib/api/client';

export interface ApiPortalApprovalItem {
  id: number;
  ref_key: string;
  item: string;
  child_user_id: number;
  child: string;
  requested: string;
  teacher: string;
  verified: boolean;
  rating: string;
  price_ugx: number;
  status: 'pending' | 'approved' | 'declined' | string;
  payment_method: string;
  decided_at?: string;
}

export interface ApiPortalOfficeHour {
  id: number;
  slot: string;
  teacher: string;
  place: string;
  booked: boolean;
  booked_at?: string;
}

export interface ApiParentApprovalsResponse {
  approvals: ApiPortalApprovalItem[];
  office_hours: ApiPortalOfficeHour[];
}

export interface ApiAttendanceChildOption {
  id: number;
  name: string;
}

export interface ApiAttendanceFeedDay {
  id: number;
  child_user_id: number;
  day: string;
  detail: string;
  status: string;
}

export interface ApiAbsenceExcuseRecord {
  id: number;
  child_user_id: number;
  child_name: string;
  reason: string;
  note: string;
  excuse_date: string;
  created_at: string;
}

export interface ApiParentAttendanceResponse {
  children: ApiAttendanceChildOption[];
  feed: ApiAttendanceFeedDay[];
  excuses: ApiAbsenceExcuseRecord[];
}

const APPROVALS_KEY = ['family', 'portal', 'approvals'] as const;
const attendanceKey = (childUserId?: number) => ['family', 'portal', 'attendance', childUserId ?? 0] as const;

async function famFetch<T>(path: string, init?: RequestInit): Promise<T> {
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

export function useParentApprovals() {
  return useQuery<ApiParentApprovalsResponse>({
    queryKey: APPROVALS_KEY,
    queryFn: () => famFetch<ApiParentApprovalsResponse>('/api/v1/family/portal/approvals/'),
  });
}

export function useDecideParentApproval() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, decision, paymentMethod }: { id: number; decision: 'approved' | 'declined'; paymentMethod?: string }) =>
      famFetch<ApiPortalApprovalItem>(`/api/v1/family/portal/approvals/${id}/decide/`, {
        method: 'POST',
        body: JSON.stringify({ decision, payment_method: paymentMethod ?? '' }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: APPROVALS_KEY });
    },
  });
}

export function useBookOfficeHour() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      famFetch<ApiPortalOfficeHour>(`/api/v1/family/portal/office-hours/${id}/book/`, {
        method: 'POST',
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: APPROVALS_KEY });
    },
  });
}

export function useParentAttendance(childUserId?: number) {
  return useQuery<ApiParentAttendanceResponse>({
    queryKey: attendanceKey(childUserId),
    queryFn: () => {
      const qs = childUserId ? `?child=${encodeURIComponent(String(childUserId))}` : '';
      return famFetch<ApiParentAttendanceResponse>(`/api/v1/family/portal/attendance/${qs}`);
    },
  });
}

export function useExcuseAbsence() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { child_user_id: number; reason: string; note: string }) =>
      famFetch<ApiAbsenceExcuseRecord>('/api/v1/family/portal/attendance/excuse/', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['family', 'portal', 'attendance'] });
    },
  });
}
