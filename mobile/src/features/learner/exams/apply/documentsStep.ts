/**
 * Step 4 of the exam application, Documents (Edwin's School Connect mockup 09, approved 19 Dec 2026): what the
 * sitting asks the candidate to send, the file sent for each and where the centre's check of it stands, and the
 * guardian's approval. The list comes from the sitting's requirements; the centre checks each file once the
 * application is with it.
 */
import type { components } from '@/lib/api/schema';

import { CHOICES, consentCard, whenLabel } from './candidateStep';

type ApiApplication = components['schemas']['ExamApplication'];
type ApiDocument = ApiApplication['documents'][number];

export type DocumentsStepInput = Pick<ApiApplication, 'id' | 'reference' | 'status' | 'requirement' | 'documents' | 'guardian' | 'guardian_consent'>;

export type DocumentState = 'missing' | 'uploaded' | 'verified' | 'correction';

export interface DocumentRow {
  key: string;
  label: string;
  required: boolean;
  state: DocumentState;
  /** The checklist's line: "Uploaded · Verified". */
  status: string;
  /** What the centre asked for when it sent the file back. */
  note: string;
  file: { id: number; name: string; size: string; uploaded: string; image: boolean } | null;
}

export interface GuardianApproval {
  approved: boolean;
  title: string;
  who: string;
  line: string;
  canAsk: boolean;
}

export interface DocumentsStepData {
  applicationId: number;
  reference: string;
  editable: boolean;
  rows: DocumentRow[];
  /** The required documents still to send, or to send again. */
  missing: string[];
  guardian: GuardianApproval;
}

/** The API's own limit (examreg maxDocBytes). */
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
export const DOCUMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];

const EDITABLE = new Set(['draft', 'info_required', 'returned']);
const STATE: Record<ApiDocument['status'], DocumentState> = { pending: 'uploaded', accepted: 'verified', rejected: 'correction' };
const KB = 1024;

export function sizeLabel(bytes: number): string {
  return bytes >= KB * KB ? `${(bytes / (KB * KB)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / KB))} KB`;
}

export function relationshipLabel(value: unknown): string {
  return CHOICES.relationship.find((r) => r.value === value)?.label ?? '';
}

function statusLine(state: DocumentState, required: boolean): string {
  switch (state) {
    case 'verified':
      return 'Uploaded · Verified';
    case 'correction':
      return 'Uploaded · Correction requested';
    case 'uploaded':
      return 'Uploaded';
    default:
      return `${required ? 'Required' : 'Optional'} · Not uploaded`;
  }
}

function guardianApproval(app: DocumentsStepInput, editable: boolean): GuardianApproval {
  const c = app.guardian_consent;
  const card = consentCard(c, editable);
  if (c.status !== 'approved') return { approved: false, title: card.title, who: '', line: card.line, canAsk: card.canAsk };
  const relation = c.by && c.by === app.guardian?.name ? relationshipLabel(app.guardian.relationship) : '';
  const who = c.by || 'Your guardian';
  return { approved: true, title: 'Approved by Guardian', who: relation ? `${who} (${relation})` : who, line: c.at ? `Approved ${whenLabel(c.at)}` : 'Approved on Maple', canAsk: false };
}

export function adaptDocumentsStep(app: DocumentsStepInput): DocumentsStepData {
  const editable = EDITABLE.has(app.status);
  const rows = app.requirement.documents.map((spec): DocumentRow => {
    const sent = app.documents.find((d) => d.key === spec.key);
    const state = sent ? STATE[sent.status] : 'missing';
    return {
      ...spec,
      state,
      status: statusLine(state, spec.required),
      note: sent?.note ?? '',
      file: sent
        ? { id: sent.id, name: sent.file_name, size: sizeLabel(sent.size_bytes), uploaded: `Uploaded ${whenLabel(sent.at)}`, image: sent.mime_type.startsWith('image/') }
        : null,
    };
  });
  return {
    applicationId: app.id,
    reference: app.reference,
    editable,
    rows,
    missing: rows.filter((r) => r.required && (r.state === 'missing' || r.state === 'correction')).map((r) => r.label),
    guardian: guardianApproval(app, editable),
  };
}

/** Why a file can't be sent, or nothing when it can. */
export function fileProblem(f: { name: string; type: string; size?: number }): string {
  if (!DOCUMENT_TYPES.includes(f.type)) return `${f.name} isn’t a PDF, JPG or PNG.`;
  if (f.size === 0) return `${f.name} is empty.`;
  return (f.size ?? 1) > MAX_DOCUMENT_BYTES ? `${f.name} is larger than 10 MB.` : '';
}

/** The document a single dropped file must be for: the only required one still to send. */
export function onlyMissing(page: DocumentsStepData): string | null {
  const open = page.rows.filter((r) => page.missing.includes(r.label));
  return open.length === 1 ? open[0].key : null;
}
