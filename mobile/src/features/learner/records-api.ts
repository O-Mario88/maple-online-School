import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { Picture } from '@/components/picture';
import type { Feedback } from '@/features/learner/feedback/FeedbackParts';
import type { Page } from '@/features/learner/projects/useProjects';
import type { Room } from '@/features/learner/squad/useSquad';
import type { Work } from '@/features/learner/work/useWork';
import type { WorkUploadItem } from '@/mock/assignment-work';
import { API_URL, session } from '@/lib/api/client';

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
      // ignore non-json error body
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

const learnerAsset = (file: string): Picture => pic(`/api/v1/site/assets/learner/${file}`);

// ---- 1. Learning Passport ----------------------------------------------------

export interface ApiLearnerPassport {
  learner: string;
  id: string;
  records: { term: string; school: string; class: string; average: number; verified: boolean }[];
  certificates: { title: string; issuer: string; date: string; credential: string }[];
  self_study: { title: string; hours: number; completed: boolean }[];
}

export function useLearnerPassport() {
  return useQuery<ApiLearnerPassport>({
    queryKey: ['learner', 'passport'],
    queryFn: () => apiJson<ApiLearnerPassport>('/api/v1/learner/passport/'),
  });
}

// ---- 2. Maple Shorts ---------------------------------------------------------

export interface ApiLearnerShort {
  id: string;
  title: string;
  subject: string;
  teacher: string;
  seconds: number;
  likes: number;
  saved: boolean;
}

export function useLearnerShorts() {
  return useQuery<{ shorts: ApiLearnerShort[] }>({
    queryKey: ['learner', 'shorts'],
    queryFn: () => apiJson<{ shorts: ApiLearnerShort[] }>('/api/v1/learner/shorts/'),
  });
}

export function useSaveLearnerShort() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (slug: string) =>
      apiJson<{ id: number; short_ref: string; saved: boolean }>(
        `/api/v1/learner/shorts/${encodeURIComponent(slug)}/save/`,
        { method: 'POST' },
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['learner', 'shorts'] });
    },
  });
}

// ---- 3. Learner Projects -----------------------------------------------------

interface ApiProjectRaw {
  id: string;
  title: string;
  subject: string;
  status: string;
  date: string;
  progress: number;
  team?: string;
  milestones_done?: number;
  milestones_total?: number;
  thumb: string;
  hero: string;
  card: string;
  description: string;
  objectives: { knowledge: string; skills: string; values: string };
  skills: string[];
  tasks: { id: number; title: string; state: 'done' | 'doing' | 'todo' }[];
  instructions: string[];
  race?: { relevance: number; accuracy: number; coherence: number; excellence: number };
  competency?: { kusva: number[]; skills: number[]; profile: number[] };
  feedback?: { teacher: string; date: string; text: string };
}

export interface ApiLearnerProjectsResponse {
  learner_name: string;
  projects: ApiProjectRaw[];
  subjects: string[];
  attachments: { title: string; meta: string; icon: string }[];
  discussion: { who: string; text: string; when: string }[];
}

export function adaptProjectsPage(raw: ApiLearnerProjectsResponse): Page {
  return {
    projects: raw.projects.map((p) => ({
      ...p,
      status: p.status as Page['projects'][number]['status'],
      skills: p.skills as Page['projects'][number]['skills'],
      thumb: pic(p.thumb) as unknown as number,
      hero: pic(p.hero) as unknown as number,
    })),
    subjects: raw.subjects,
    pageIcon: learnerAsset('proj-page.png') as unknown as number,
    statIcons: {
      total: learnerAsset('proj-stat-1.png') as unknown as number,
      completed: learnerAsset('proj-stat-2.png') as unknown as number,
      in_progress: learnerAsset('proj-stat-3.png') as unknown as number,
      upcoming: learnerAsset('proj-stat-4.png') as unknown as number,
      attention: learnerAsset('proj-stat-5.png') as unknown as number,
    },
    raceIcons: {
      relevance: learnerAsset('proj-race-r.png') as unknown as number,
      accuracy: learnerAsset('proj-race-a.png') as unknown as number,
      coherence: learnerAsset('proj-race-c.png') as unknown as number,
      excellence: learnerAsset('proj-race-e.png') as unknown as number,
    },
    compIcons: Array.from({ length: 12 }, (_, i) => learnerAsset(`proj-comp-${i + 1}.png`) as unknown as number),
    sectionIcons: {
      kusva: learnerAsset('proj-sec-kusva.png') as unknown as number,
      skills: learnerAsset('proj-sec-skills.png') as unknown as number,
      profile: learnerAsset('proj-sec-profile.png') as unknown as number,
    },
    subjectIcon: learnerAsset('proj-subject.png') as unknown as number,
    teacherPhoto: learnerAsset('proj-teacher.png') as unknown as number,
    attachments: raw.attachments.map((a) => ({
      title: a.title,
      meta: a.meta,
      icon: pic(a.icon) as unknown as number,
    })),
    discussion: raw.discussion,
  };
}

export function useLearnerProjects() {
  return useQuery<ApiLearnerProjectsResponse>({
    queryKey: ['learner', 'project-board'],
    queryFn: () => apiJson<ApiLearnerProjectsResponse>('/api/v1/learner/project-board/'),
  });
}

/** Alias used by the Assignments Hub to display photo-backed Project work cards from Postgres. */
export const useLearnerProjectBoard = useLearnerProjects;

/** Resolve a learner asset path (e.g. /api/v1/site/assets/learner/...) to an Image source. */
export function learnerAssetSource(path: string | null | undefined): Picture {
  return pic(path);
}

export function useProposeLearnerProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { title: string; subject: string }) =>
      apiJson<{ id: string; title: string; subject: string; status: string }>('/api/v1/learner/project-board/', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['learner', 'project-board'] });
    },
  });
}

// ---- 4. Study Squads ---------------------------------------------------------

export interface ApiLearnerSquadsResponse {
  me: string;
  avatar: string;
  people: Record<string, { name: string; face: string | null }>;
  squads: {
    id: string;
    name: string;
    level: string;
    subject: string;
    icon: string;
    code: string;
    moderator: string;
    tagline: string;
    members: string[];
    goal: { label: string; done: number; target: number; daysLeft: number; mine: number };
    streak: { days: number; week: ('done' | 'today' | 'next')[] };
    scores: Record<string, { week: number; month: number }>;
    /** Mates who switched the squad leaderboard off: no points, not on the board. */
    offBoard?: string[];
    activity: { questions: number; sessions: number; resources: number; messages: number };
    chat: { id: string; who: string; time: string; text: string; image?: string; voice?: number; reactions: Record<string, number> }[];
    sessions: { id: string; when: string; title: string; going: string[]; count: number; live: boolean; icon: string }[];
    resources: { id: string; title: string; meta: string; by: string; kind: 'pdf' | 'video' | 'link' | 'sheet' }[];
    tasks: { db_id?: number; id: string; title: string; who: string; due: string; done: boolean }[];
  }[];
}

export function adaptSquadRoom(raw: ApiLearnerSquadsResponse): { room: Room; avatar: Picture } {
  const people: Room['people'] = {};
  for (const [k, p] of Object.entries(raw.people ?? {})) {
    people[k] = { name: p.name, face: p.face ? (pic(p.face) as unknown as number) : null };
  }
  const room: Room = {
    me: raw.me,
    people,
    squads: (raw.squads ?? []).map((sq) => ({
      ...sq,
      icon: pic(sq.icon) as unknown as number,
      chat: sq.chat.map((c) => ({
        ...c,
        image: c.image ? (pic(c.image) as unknown as number) : undefined,
      })),
      sessions: sq.sessions.map((s) => ({
        ...s,
        icon: pic(s.icon) as unknown as number,
      })),
    })),
    headerIcon: learnerAsset('sq-squads.png') as unknown as number,
    icons: {
      target: learnerAsset('sq-target.png') as unknown as number,
      flame: learnerAsset('sq-flame.png') as unknown as number,
      trophy: learnerAsset('sq-trophy.png') as unknown as number,
      chat: learnerAsset('sq-chat.png') as unknown as number,
      medal: learnerAsset('sq-medal.png') as unknown as number,
      crown: learnerAsset('sq-crown.png') as unknown as number,
      calendar: learnerAsset('sq-cal-head.png') as unknown as number,
      resources: learnerAsset('sq-res-head.png') as unknown as number,
      hero: learnerAsset('sq-hero.jpg') as unknown as number,
    },
    resourceIcons: {
      pdf: learnerAsset('sq-res-pdf.png') as unknown as number,
      video: learnerAsset('sq-res-video.png') as unknown as number,
      link: learnerAsset('sq-res-link.png') as unknown as number,
      sheet: learnerAsset('sq-res-sheet.png') as unknown as number,
    },
    activityIcons: {
      questions: learnerAsset('sq-act-questions.png') as unknown as number,
      sessions: learnerAsset('sq-act-sessions.png') as unknown as number,
      resources: learnerAsset('sq-act-resources.png') as unknown as number,
      messages: learnerAsset('sq-act-messages.png') as unknown as number,
    },
  };
  return { room, avatar: pic(raw.avatar) };
}

export function useLearnerSquads() {
  return useQuery<ApiLearnerSquadsResponse>({
    queryKey: ['learner', 'squads'],
    queryFn: () => apiJson<ApiLearnerSquadsResponse>('/api/v1/learner/squads/'),
  });
}

// ---- 5. Learner Assignment Work & Feedback -----------------------------------

export function useLearnerAssignmentWork(ref: string) {
  const safeRef = ref.trim() || 'default';
  return useQuery<Work>({
    queryKey: ['learner', 'assignment-work', safeRef],
    queryFn: async () => {
      const raw = await apiJson<Record<string, unknown>>(
        `/api/v1/learner/assignments/${encodeURIComponent(safeRef)}/work/`,
      );
      const resources = ((raw.resources as { title: string; meta: string; icon: string; action: string }[]) ?? []).map((r) => ({
        ...r,
        icon: pic(r.icon) as unknown as number,
      }));
      const pages = ((raw.pages as string[]) ?? []).map((p) => pic(p) as unknown as number);
      const vivaRaw = (raw.viva as { frame?: string; seconds?: number; max?: number }) ?? {};
      const diagramRaw = typeof raw.diagram === 'string' && raw.diagram ? pic(raw.diagram) : undefined;
      const graphRaw = typeof raw.graph === 'string' && raw.graph ? pic(raw.graph) : undefined;
      return {
        ...(raw as unknown as Work),
        diagram: diagramRaw as unknown as number,
        graph: graphRaw as unknown as number,
        steps: Array.isArray(raw.steps) ? (raw.steps as Work['steps']) : [],
        checklist: Array.isArray(raw.checklist) ? (raw.checklist as Work['checklist']) : [],
        submitFiles: Array.isArray(raw.submitFiles) ? (raw.submitFiles as Work['submitFiles']) : [],
        uploads: Array.isArray(raw.uploads) ? (raw.uploads as WorkUploadItem[]) : [],
        heroBlueprint: learnerAsset('assign-hero-blueprint.png') as unknown as number,
        finalAnswer: typeof raw.finalAnswer === 'string' ? raw.finalAnswer : '',
        code: typeof raw.code === 'string' ? raw.code : '',
        codeLanguage: typeof raw.codeLanguage === 'string' && raw.codeLanguage ? raw.codeLanguage : 'Python 3',
        codeFilename: typeof raw.codeFilename === 'string' && raw.codeFilename ? raw.codeFilename : 'main.py',
        expectedOutput: typeof raw.expectedOutput === 'string' ? raw.expectedOutput : '',
        expectedOutputHint: typeof raw.expectedOutputHint === 'string' ? raw.expectedOutputHint : '',
        weight: typeof raw.weight === 'string' && raw.weight ? raw.weight : String(raw.countsToward ?? '10%'),
        competencyTag: typeof raw.competencyTag === 'string' ? raw.competencyTag : '',
        competencyTags: Array.isArray(raw.competencyTags) ? (raw.competencyTags as string[]) : ['Application', 'Problem solving'],
        status: (typeof raw.status === 'string' ? raw.status : 'draft') as Work['status'],
        receiptCode: typeof raw.receiptCode === 'string' ? raw.receiptCode : '',
        submittedAtLabel: typeof raw.submittedAtLabel === 'string' ? raw.submittedAtLabel : '',
        resources,
        pages,
        viva: {
          frame: pic(vivaRaw.frame) as unknown as number,
          seconds: vivaRaw.seconds ?? 0,
          max: vivaRaw.max ?? 60,
        },
        fileIcons: {
          text: learnerAsset('work-file-text.png') as unknown as number,
          image: learnerAsset('work-file-image.png') as unknown as number,
          video: learnerAsset('work-file-video.png') as unknown as number,
        },
      };
    },
  });
}

export interface SaveOrSubmitWorkInput {
  action?: 'save_draft' | 'submit';
  response_text: string;
  code_text?: string;
  code_language?: string;
  final_answer?: string;
  checklist?: readonly { key: string; title: string; sub: string; done: boolean }[];
  files?: readonly unknown[];
  viva_seconds?: number;
}

export interface SubmitWorkResult {
  id?: number;
  assignment: string;
  attempts_used: number;
  status: string;
  saved_at?: string;
  receipt_code?: string;
  submitted_at_label?: string;
}

export function useSubmitLearnerAssignment(ref: string) {
  const qc = useQueryClient();
  const safeRef = ref.trim() || 'default';
  return useMutation({
    mutationFn: (input: SaveOrSubmitWorkInput) =>
      apiJson<SubmitWorkResult>(
        `/api/v1/learner/assignments/${encodeURIComponent(safeRef)}/submit/`,
        { method: 'POST', body: JSON.stringify(input) },
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['learner', 'assignment-work', safeRef] });
      void qc.invalidateQueries({ queryKey: ['learner', 'work'] });
      void qc.invalidateQueries({ queryKey: ['learner-work'] });
    },
  });
}

export interface UploadAssignmentFileInput {
  file: Blob;
  filename: string;
  kind: 'file' | 'scan' | 'voice';
  durationSecs?: number;
}

export function useUploadAssignmentFile(ref: string) {
  const qc = useQueryClient();
  const safeRef = ref.trim() || 'default';
  return useMutation({
    mutationFn: async (input: UploadAssignmentFileInput): Promise<WorkUploadItem> => {
      const form = new FormData();
      form.append('file', input.file, input.filename);
      form.append('kind', input.kind);
      if (input.durationSecs != null && input.durationSecs > 0) {
        form.append('duration_secs', String(Math.round(input.durationSecs)));
      }
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/learner/assignments/${encodeURIComponent(safeRef)}/uploads/`, {
          method: 'POST',
          body: form,
        }),
      );
      if (!res.ok) {
        let msg = `Upload failed (${res.status})`;
        try {
          const err = (await res.json()) as { detail?: string };
          if (err?.detail) msg = err.detail;
        } catch {
          // ignore
        }
        throw new Error(msg);
      }
      return (await res.json()) as WorkUploadItem;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['learner', 'assignment-work', safeRef] });
    },
  });
}

export function useDeleteAssignmentUpload(ref: string) {
  const qc = useQueryClient();
  const safeRef = ref.trim() || 'default';
  return useMutation({
    mutationFn: (uploadId: number) =>
      apiJson<{ deleted: boolean; id: number }>(
        `/api/v1/learner/assignments/${encodeURIComponent(safeRef)}/uploads/${uploadId}`,
        { method: 'DELETE' },
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['learner', 'assignment-work', safeRef] });
    },
  });
}

/** Fetches an authenticated upload URL with JWT auth and returns a browser Object URL for preview/playback. */
export async function fetchAuthorizedMediaUrl(path: string): Promise<string | null> {
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return null;
  const full = path.startsWith('http://') || path.startsWith('https://') ? path : `${API_URL}${path.startsWith('/') ? path : `/${path}`}`;
  const res = await session.fetch(new Request(full, { method: 'GET' }));
  if (!res.ok) return null;
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export function useLearnerAssignmentFeedback(ref: string) {
  const safeRef = ref.trim() || 'default';
  return useQuery<Feedback>({
    queryKey: ['learner', 'assignment-feedback', safeRef],
    queryFn: async () => {
      const raw = await apiJson<Record<string, unknown>>(
        `/api/v1/learner/assignments/${encodeURIComponent(safeRef)}/feedback/`,
      );
      const teacher = (raw.teacher as Record<string, unknown>) ?? {};
      const video = (raw.video as Record<string, unknown>) ?? {};
      const pages = ((raw.pages as { image: string; thumb: string; note: string | null }[]) ?? []).map((p) => ({
        image: pic(p.image) as unknown as number,
        thumb: pic(p.thumb) as unknown as number,
        note: p.note,
      }));
      const next = ((raw.next as { key: string; title: string; sub: string; action: string; icon: string }[]) ?? []).map((n) => ({
        ...n,
        icon: pic(n.icon) as unknown as number,
      }));
      return {
        ...(raw as unknown as Feedback),
        sub: typeof raw.sub === 'string' && raw.sub ? raw.sub : 'S3 · Physics',
        scoreObtained: typeof raw.scoreObtained === 'number' ? raw.scoreObtained : 18,
        scoreMax: typeof raw.scoreMax === 'number' ? raw.scoreMax : 20,
        raceMaxPerCriterion: typeof raw.raceMaxPerCriterion === 'number' ? raw.raceMaxPerCriterion : 5,
        cbcLevel: typeof raw.cbcLevel === 'string' ? raw.cbcLevel : 'CBC · Exceeding expectations',
        correctionFormula: typeof raw.correctionFormula === 'string' ? raw.correctionFormula : '',
        revisitSkill: typeof raw.revisitSkill === 'string' ? raw.revisitSkill : '',
        nextStepsSummary: typeof raw.nextStepsSummary === 'string' ? raw.nextStepsSummary : '',
        practiceResult: (raw.practiceResult as Feedback['practiceResult']) ?? null,
        teacher: {
          ...(teacher as unknown as Feedback['teacher']),
          country: typeof teacher.country === 'string' ? teacher.country : 'Uganda',
          verified: teacher.verified !== false,
          photo: pic(teacher.photo as string) as unknown as number,
        },
        video: {
          ...(video as unknown as Feedback['video']),
          title: typeof video.title === 'string' && video.title ? video.title : 'Video walkthrough',
          subtitle: typeof video.subtitle === 'string' ? video.subtitle : '',
          frame: pic(video.frame as string) as unknown as number,
        },
        pages,
        next,
      };
    },
  });
}

export function useSaveRemedialPractice(ref: string) {
  const qc = useQueryClient();
  const safeRef = ref.trim() || 'default';
  return useMutation({
    mutationFn: (input: { correct: number; total: number; picks: readonly (number | null)[] }) =>
      apiJson<{ correct: number; total: number; picks: (number | null)[]; completedAt: string }>(
        `/api/v1/learner/assignments/${encodeURIComponent(safeRef)}/practice/`,
        { method: 'POST', body: JSON.stringify(input) },
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['learner', 'assignment-feedback', safeRef] });
    },
  });
}
