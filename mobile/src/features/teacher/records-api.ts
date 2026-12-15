import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { Picture } from '@/components/picture';
import { Maple } from '@/constants/maple';
import type { TeacherMe } from '@/features/teacher/frame/TeacherFrame';
import { API_URL, session } from '@/lib/api/client';
import type { IconName } from '@/lib/icons';
import type { HostChatMsg, HostMaterial, HostQuizOption, HostStudentTile, HostToolKey, TeacherHost } from '@/mock/teacher-host';

async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
  };
  const res = await session.fetch(new Request(`${API_URL}${path}`, { ...init, headers }));
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const err = (await res.json()) as { detail?: string; message?: string };
      if (err?.detail) msg = err.detail;
      else if (err?.message) msg = err.message;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

function pic(path: string | null | undefined): Picture {
  if (!path) return '' as unknown as Picture;
  if (path.startsWith('http://') || path.startsWith('https://')) return { uri: path };
  const clean = path.startsWith('/') ? path : `/${path}`;
  return { uri: `${API_URL}${clean}` };
}

interface ApiTeacherMe {
  name: string;
  avatar: string;
  notifications: number;
  mode: string;
}

function adaptTeacherMe(me: ApiTeacherMe): TeacherMe {
  return {
    name: me.name || 'Teacher',
    avatar: pic(me.avatar) as unknown as number,
    notifications: me.notifications ?? 0,
    mode: me.mode || 'Teacher Mode',
  };
}

// ---- 1. Teacher Live Host Console --------------------------------------------

const HOST_NAV: { label: HostToolKey; icon: IconName }[] = [
  { label: 'Whiteboard', icon: 'edit' },
  { label: 'Slides / PDF', icon: 'notes' },
  { label: 'Screen Share', icon: 'screen' },
  { label: 'Media (Video)', icon: 'video' },
  { label: 'Activities', icon: 'clipboard' },
  { label: 'Pulse Quiz', icon: 'heart' },
  { label: 'Breakout Rooms', icon: 'people' },
  { label: 'Class Tools', icon: 'code' },
  { label: 'Settings', icon: 'settings' },
];

const HOST_BARS = [
  { h: 0.72, color: Maple.successText }, { h: 0.9, color: Maple.successText },
  { h: 0.82, color: Maple.success }, { h: 0.42, color: Maple.error },
  { h: 0.65, color: Maple.success }, { h: 0.95, color: Maple.successText },
  { h: 0.78, color: Maple.success }, { h: 0.54, color: Maple.warning },
  { h: 0.36, color: Maple.error }, { h: 0.6, color: Maple.success },
  { h: 0.88, color: Maple.successText }, { h: 0.7, color: Maple.success },
  { h: 0.46, color: Maple.error }, { h: 0.58, color: Maple.warning },
  { h: 0.82, color: Maple.successText }, { h: 0.64, color: Maple.warning },
  { h: 0.86, color: Maple.successText }, { h: 0.74, color: Maple.success },
  { h: 0.48, color: Maple.warning }, { h: 0.62, color: Maple.success },
];

interface ApiTeacherHostResponse {
  me: ApiTeacherMe;
  session: null | {
    sessionId: string;
    course: string;
    topic: string;
    elapsedSeconds: number;
    studentsCount: number;
    coTeachersCount: number;
    teacherVideo: string;
    materials: HostMaterial[];
    pdf: TeacherHost['pdf'];
    studentTiles: { id: string; name: string; photo: string; muted?: boolean }[];
    drawStudentId: string;
    othersCount: number;
    pulseQuiz: { durationSeconds: number; question: string; options: HostQuizOption[] };
    comprehension: { percent: number; strong: number; good: number; help: number; stuck: number };
    breakoutRooms: { id: string; name: string; students: number }[];
    chat: { id: string; name: string; time: string; text: string; photo: string }[];
  };
}

export function useTeacherHost(sessionSlug?: string) {
  return useQuery<{ me: TeacherMe; session: TeacherHost | null }>({
    queryKey: ['teacher', 'host', sessionSlug ?? ''],
    queryFn: async () => {
      const qs = sessionSlug ? `?session=${encodeURIComponent(sessionSlug)}` : '';
      const raw = await apiJson<ApiTeacherHostResponse>(`/api/v1/teacher/host/${qs}`);
      const me = adaptTeacherMe(raw.me);
      if (!raw.session) return { me, session: null };
      const s = raw.session;
      const host: TeacherHost = {
        sessionId: s.sessionId,
        course: s.course,
        topic: s.topic,
        elapsedSeconds: s.elapsedSeconds,
        studentsCount: s.studentsCount,
        coTeachersCount: s.coTeachersCount,
        teacherVideo: pic(s.teacherVideo) as unknown as number,
        nav: HOST_NAV,
        materials: s.materials,
        pdf: s.pdf,
        studentTiles: s.studentTiles.map((t): HostStudentTile => ({
          id: t.id,
          name: t.name,
          photo: pic(t.photo) as unknown as number,
          muted: t.muted,
        })),
        drawStudentId: s.drawStudentId,
        othersCount: s.othersCount,
        pulseQuiz: s.pulseQuiz,
        comprehension: {
          percent: s.comprehension.percent,
          legend: [
            { label: `Strong (${s.comprehension.strong})`, color: Maple.success },
            { label: `Good (${s.comprehension.good})`, color: Maple.success },
            { label: `Needs Help (${s.comprehension.help})`, color: Maple.warning },
            { label: `Stuck (${s.comprehension.stuck})`, color: Maple.error },
          ],
          bars: HOST_BARS,
        },
        breakoutRooms: s.breakoutRooms,
        chat: s.chat.map((c): HostChatMsg => ({
          id: c.id,
          name: c.name,
          time: c.time,
          text: c.text,
          photo: pic(c.photo) as unknown as number,
        })),
      };
      return { me, session: host };
    },
  });
}

export interface ApiTeacherShortClip {
  id: string;
  title: string;
  subject: string;
  source: string;
  moment: string;
  status: string;
}

export function useTeacherShorts() {
  return useQuery<{ clips: ApiTeacherShortClip[] }>({
    queryKey: ['teacher', 'shorts'],
    queryFn: () => apiJson<{ clips: ApiTeacherShortClip[] }>('/api/v1/teacher/shorts/'),
  });
}

export function usePublishTeacherShort() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      clip_ref: string;
      title: string;
      subject_label: string;
      source_label: string;
      moment_label: string;
    }) =>
      apiJson<{ id: number; clip_ref: string; status: string }>('/api/v1/teacher/shorts/', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['teacher', 'shorts'] });
    },
  });
}
