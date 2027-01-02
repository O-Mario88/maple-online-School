/**
 * The design build's workspace: the sample's work, with everything the learner does kept on the page instead of sent.
 * It answers as the Go API does, so the page is the same one.
 */
import { Asset } from 'expo-asset';
import { useMemo, useState } from 'react';
import { Linking } from 'react-native';

import type { Picture } from '@/components/picture';
import type { MockData } from '@/mock';

import type { Thinking, UploadKind, WorkActions, WorkFile, WorkPage, WorkUpload } from './workspace';

type Sample = MockData['learner']['assignmentWork'];

const TODAY_END = 'T23:59:00+03:00';

/** An address for a picture bundled with the design build, or read from the design database. */
export function addressOf(picture: Picture | null | undefined): string {
  if (typeof picture === 'number') return Asset.fromModule(picture).uri;
  if (picture && typeof picture === 'object' && 'uri' in picture) return picture.uri ?? '';
  return typeof picture === 'string' ? picture : '';
}

const endOfToday = () => `${new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Kampala' }).format(new Date())}${TODAY_END}`;

function hrefOf(opens: Sample['resources'][number]['opens']): string {
  if ('file' in opens && opens.file) return addressOf(opens.file);
  if ('squad' in opens) return `/learn/squads/${opens.squad}`;
  return '/learn/lesson';
}

function pageFrom(w: Sample, thinking: Thinking | null): WorkPage {
  const scans = w.pages.map((page, i): WorkUpload => ({ id: i + 1, kind: 'scan', filename: `Page ${i + 1}.jpg`, content_type: 'image/jpeg', size_bytes: 0, duration_secs: 0, created_at: '', path: addressOf(page) }));
  return {
    ref: w.id,
    version: '',
    assessment_id: null,
    paper: null,
    thinking,
    title: w.title,
    subject: w.subject,
    subtitle: w.subtitle,
    kind: w.kind,
    due_at: endOfToday(),
    scenario: w.scenario,
    competency: w.competency,
    competency_tag: w.competencyTag,
    steps: [...w.steps],
    diagram: w.diagram,
    graph: addressOf(w.graph),
    resources: w.resources.map((r) => ({ title: r.title, meta: r.meta, icon: '', action: r.action, href: hrefOf(r.opens), file_name: '' })),
    solution: w.solution,
    final_answer: w.finalAnswer,
    code: w.code,
    code_language: w.codeLanguage,
    code_filename: w.codeFilename,
    expected_output: w.expectedOutput,
    expected_output_hint: w.expectedOutputHint,
    checklist: [...w.checklist],
    uploads: scans,
    files: w.files.map((f) => ({ key: f.key, name: f.name, kind: f.kind, content_type: '', size_bytes: f.sizeBytes, pages: f.pages, duration_secs: 0, added_at: null, path: '' })),
    viva: { required: true, alone: false, max_seconds: w.viva.maxSeconds, frame: '', tips: [...w.viva.tips] },
    attempts_used: w.attempts.used,
    attempts_max: w.attempts.max,
    assessment_label: w.assessment,
    rubric: [],
    weight: w.weight,
    status: 'draft',
    returned: null,
    timed: null,
    peer_review: false,
    editable: true,
    closed: false,
    receipt_code: '',
    submitted_at: null,
    late_seconds: 0,
    saved_at: new Date().toISOString(),
  };
}

/** The files list follows what was added, as the API's does. */
function withUploads(page: WorkPage, uploads: readonly WorkUpload[]): WorkPage {
  const scans = uploads.filter((u) => u.kind === 'scan').length;
  const own = uploads
    .filter((u) => u.kind !== 'scan')
    .map((u): WorkFile => ({ key: `upload-${u.id}`, name: u.filename, kind: u.kind === 'voice' ? 'audio' : u.content_type.startsWith('image/') ? 'image' : 'other', content_type: u.content_type, size_bytes: u.size_bytes, pages: 0, duration_secs: u.duration_secs, added_at: u.created_at, path: u.path }));
  const made = page.files.filter((f) => f.key === 'solution' || (f.key === 'scans' && scans > 0)).map((f) => (f.key === 'scans' ? { ...f, pages: scans } : f));
  return {
    ...page,
    uploads: [...uploads],
    files: [...made, ...own],
    checklist: page.checklist.map((c) => (c.key === 'viva' ? { ...c, done: uploads.some((u) => u.kind === 'voice') } : c)),
    saved_at: new Date().toISOString(),
  };
}

export function useSampleWork(sample: Sample, thinking: Thinking | null = null): { work: WorkPage; actions: WorkActions } {
  const [work, setWork] = useState(() => pageFrom(sample, thinking));
  const actions = useMemo<WorkActions>(
    () => ({
      save: async () => {
        setWork((w) => ({ ...w, saved_at: new Date().toISOString() }));
        return '';
      },
      start: async () => undefined,
      readAgain: async () => pageFrom(sample, thinking),
      submit: async () => setWork((w) => ({ ...w, status: 'submitted', editable: w.attempts_used + 1 < w.attempts_max, attempts_used: w.attempts_used + 1, submitted_at: new Date().toISOString() })),
      upload: async (kind: UploadKind, file, seconds) =>
        setWork((w) => {
          const added: WorkUpload = { id: Date.now() + w.uploads.length, kind, filename: file.name, content_type: file.type, size_bytes: file.size ?? 0, duration_secs: Math.round(seconds ?? 0), created_at: new Date().toISOString(), path: file.uri };
          return withUploads(w, [...w.uploads.filter((u) => kind !== 'voice' || u.kind !== 'voice'), added]);
        }),
      remove: async (id) => setWork((w) => withUploads(w, w.uploads.filter((u) => u.id !== id))),
      open: async ({ path }) => {
        if (path) await Linking.openURL(path);
      },
      address: async (upload) => upload.path,
    }),
    [sample, thinking],
  );
  return { work, actions };
}
