import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { Picture } from '@/components/picture';
import { Maple } from '@/constants/maple';
import type { TeacherMe } from '@/features/teacher/frame/TeacherFrame';
import { API_URL, session } from '@/lib/api/client';
import type { IconName } from '@/lib/icons';
import type { TeacherDest } from '@/lib/teacher-home';
import type { HostChatMsg, HostMaterial, HostQuizOption, HostStudentTile, HostToolKey, TeacherHost } from '@/mock/teacher-host';
import type { SourceKey, StudioLevel, StudioNew } from '@/mock/teacher-studio';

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

const teacherAsset = (file: string): Picture => pic(`/api/v1/site/assets/teacher/${file}`);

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

// ---- 2. Teacher AI Course Studio ---------------------------------------------

const STUDIO_SOURCES: { key: SourceKey; label: string; short?: string; icon: IconName; color: string }[] = [
  { key: 'file', label: 'Upload File', icon: 'upload', color: Maple.blue },
  { key: 'youtube', label: 'YouTube Playlist', short: 'YouTube', icon: 'playFill', color: Maple.error },
  { key: 'classroom', label: 'Google Classroom', icon: 'people', color: Maple.successText },
  { key: 'text', label: 'Text / Paste', icon: 'notes', color: Maple.blue },
  { key: 'paper', label: 'Past Paper', icon: 'clipboard', color: Maple.blue },
];

const STUDIO_SUPPORTED: { label: string; icon: IconName; color: string }[] = [
  { label: 'PDF\nSyllabus', icon: 'notes', color: Maple.error },
  { label: 'Past Exam\nPapers', icon: 'clipboard', color: Maple.blue },
  { label: 'Worksheets', icon: 'notes', color: Maple.blue },
  { label: 'Textbooks', icon: 'book', color: Maple.successText },
  { label: 'Images', icon: 'gallery', color: Maple.warning },
];

const STUDIO_LINK_SOURCES: { label: string; icon: IconName; color: string }[] = [
  { label: 'YouTube\nPlaylist', icon: 'playFill', color: Maple.error },
  { label: 'Google\nClassroom', icon: 'people', color: Maple.successText },
];

const STUDIO_STEPS = [
  { label: 'Reading and analysing content...', phone: 'Analysing content...', at: 2 },
  { label: 'Identifying key topics and competencies...', phone: 'Identifying key topics...', at: 8 },
  { label: 'Generating 3-level subject structure...', phone: 'Generating subject structure...', at: 18 },
  { label: 'Creating interactive quizzes...', phone: 'Creating quizzes...', at: 32 },
  { label: 'Adding learning objectives and tags...', phone: 'Adding competency tags...', at: 45 },
  { label: 'Almost ready...', phone: 'Done!', at: 58 },
];

const STUDIO_NAV: { label: string; icon: IconName; go: TeacherDest }[] = [
  { label: 'Create New', icon: 'edit', go: '/teach/studio' },
  { label: 'My Subjects', icon: 'book', go: '/teach/course-editor' },
  { label: 'Imported Content', icon: 'upload', go: '/teach/library' },
  { label: 'Question Bank', icon: 'clipboard', go: '/teach/studio' },
  { label: 'Templates', icon: 'columns', go: '/teach/studio' },
  { label: 'Competency Tags', icon: 'flag', go: '/teach/studio' },
  { label: 'Drafts', icon: 'notes', go: '/teach/course-editor' },
  { label: 'Published Subjects', icon: 'check', go: '/teach/storefront' },
  { label: 'Settings', icon: 'settings', go: '/teach/studio' },
];

const STUDIO_TEMPLATES = [
  { title: 'Past-paper bootcamp', detail: '4 weeks · timed papers with walkthroughs' },
  { title: 'Full-term syllabus subject', detail: '3 levels · lessons, quizzes and tags' },
  { title: 'Revision sprint', detail: '10 short lessons · daily quizzes' },
];

const STUDIO_SETTINGS = [
  { label: 'Who can see it', options: ['Only me (draft)', 'My classes', 'Everyone on Maple'] },
  { label: 'Price', options: ['Free for my classes', 'UGX 25,000', 'UGX 50,000'] },
  { label: 'Pass mark for each quiz', options: ['50%', '60%', '70%'] },
];

interface ApiTeacherStudioResponse {
  me: ApiTeacherMe;
  course: null | {
    slug: string;
    sampleFile: string;
    title: string;
    status: string;
    description: string;
    lessons: number;
    board: string;
    subject: string;
    cover: string;
    objectives: string[];
    levels: StudioLevel[];
    lesson: { title: string; length: string; video: string };
    quiz: { kind: string; marks: string; question: string; options: string[]; answer: number };
    competencies: { code: string; name: string; level: number }[];
    resources: { title: string; detail: string; icon: IconName }[];
  };
}

export function useTeacherStudio() {
  return useQuery<{ me: TeacherMe; studio: StudioNew }>({
    queryKey: ['teacher', 'studio'],
    queryFn: async () => {
      const raw = await apiJson<ApiTeacherStudioResponse>('/api/v1/teacher/studio/');
      const me = adaptTeacherMe(raw.me);
      const c = raw.course;
      const studio: StudioNew = {
        sources: STUDIO_SOURCES,
        sampleFile: c?.sampleFile || 'Upload a syllabus, worksheet, or past paper',
        supported: STUDIO_SUPPORTED,
        linkSources: STUDIO_LINK_SOURCES,
        steps: STUDIO_STEPS,
        course: {
          title: c?.title || 'Untitled Subject Draft',
          status: c?.status || 'Draft',
          description: c?.description || 'Upload a syllabus or paste your teaching outline to generate a structured subject.',
          lessons: c?.lessons ?? 0,
          board: c?.board || 'Uganda NCDC',
          subject: c?.subject || 'General',
          cover: (c?.cover ? pic(c.cover) : teacherAsset('studio-cover.jpg')) as unknown as number,
        },
        objectives: c?.objectives ?? [],
        levels: c?.levels ?? [],
        lesson: {
          title: c?.lesson.title || 'Sample lesson preview',
          length: c?.lesson.length || '00:00',
          video: (c?.lesson.video ? pic(c.lesson.video) : teacherAsset('studio-video.jpg')) as unknown as number,
        },
        quiz: c?.quiz ?? {
          kind: 'Multiple Choice',
          marks: '1 mark',
          question: 'Generate a course from your syllabus to preview interactive quiz items.',
          options: ['Option A', 'Option B', 'Option C', 'Option D'],
          answer: 0,
        },
        competencies: c?.competencies ?? [],
        resources: c?.resources ?? [],
        settings: STUDIO_SETTINGS,
        nav: STUDIO_NAV,
        templates: STUDIO_TEMPLATES,
        promo: {
          title: 'Turn any content\ninto an interactive\ncourse in 60 seconds.',
          points: ['PDF, Word, PPT, Images', 'Past papers & worksheets', 'YouTube playlists', 'Google Classroom links', 'Auto quizzes & tags'],
          robot: teacherAsset('studio-robot.png') as unknown as number,
          spark: teacherAsset('studio-spark.png') as unknown as number,
        },
      };
      return { me, studio };
    },
  });
}

// ---- 3. Teacher Shorts Creator -----------------------------------------------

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
