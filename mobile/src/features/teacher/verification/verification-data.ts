/**
 * Teach › Verification on the Go API: the teacher's application to teach (GET /api/v1/teacher-application/)
 * mapped onto the shape the approved design draws. Each kind of document the application holds is a done step
 * with when it was uploaded; Review & Approval follows the application's status. The page's fixed copy (the
 * steps, requirements and benefits) lives here so real builds never read the sample module.
 */
import { API_URL } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';

type ApiApplication = components['schemas']['TeacherApplication'];
export type VerificationDocKind = components['schemas']['TeacherApplicationDocument']['kind'];
type Avatar = number | { uri: string } | undefined;

export interface VerificationStep {
  num: number;
  title: string;
  subtitle: string;
  active: boolean;
}

export interface VerificationStatusItem {
  id: string;
  title: string;
  subtitle: string;
  done: boolean;
}

/** What the design draws: the teacher, the page's copy and where their verification stands. */
export interface VerificationKyc {
  avatar: Avatar;
  name: string;
  username: string;
  roleTitle: string;
  steps: VerificationStep[];
  idRequirements: string[];
  academicAccepted: string[];
  teachingAccepted: string[];
  benefits: { title: string; subtitle: string; icon: IconName }[];
  statusItems: VerificationStatusItem[];
}

/** The page's fixed copy, the same in the design and on the API. */
export const VERIFICATION_COPY = {
  steps: [
    { num: 1, title: 'Identity Verification', subtitle: 'National ID or Passport', active: true },
    { num: 2, title: 'Academic Qualifications', subtitle: 'Degrees and transcripts', active: false },
    { num: 3, title: 'Teaching Credentials', subtitle: 'Certificates and licenses', active: false },
    { num: 4, title: 'Review & Approval', subtitle: 'Our team will verify your\ndocuments', active: false },
  ],
  idRequirements: [
    'Clear, full document (front and back)',
    'All text must be visible and readable',
    'Photo must be clear and unedited',
    'Accepted formats: JPG, PNG, PDF',
  ],
  academicAccepted: [
    "Bachelor's, Master's, or PhD degrees",
    'Official transcripts (if available)',
    'Clearly showing your name, institution, and date',
    'Accepted formats: JPG, PNG, PDF',
  ],
  teachingAccepted: [
    'Teaching license or registration',
    'Professional teaching certificates (e.g., TEFL)',
    'Letters of employment or experience',
    'Any relevant education credentials',
  ],
  benefits: [
    { title: 'Verified Educator Badge', subtitle: 'Show a trusted badge on your profile', icon: 'shield' as IconName },
    { title: 'Higher visibility', subtitle: 'Be featured in search and recommendations', icon: 'people' as IconName },
    { title: 'Instant payouts', subtitle: 'Receive earnings without delay', icon: 'wallet' as IconName },
    { title: 'Access to school opportunities', subtitle: 'Be invited by schools to teach classes', icon: 'school' as IconName },
    { title: 'Build trust with parents', subtitle: 'Verified credentials increase confidence', icon: 'shield' as IconName },
  ],
};

/** The teacher as their storefront shows them; any part may be empty. */
export interface VerificationProfile {
  name: string;
  username: string;
  roleTitle: string;
  avatar: Avatar;
}

export interface VerificationView {
  kyc: VerificationKyc;
  uploaded: { id: boolean; degree: boolean; teaching: boolean };
  status: ApiApplication['status'];
  /** The pill beside the teacher's name. */
  badge: 'Verified' | 'Unverified';
  /** The pill on Verification Status. */
  progress: string;
  /** What the application still needs before it can be submitted. */
  missing: string[];
}

/** "2 Oct 2026, 10:24 AM", in the device's time zone. */
export function uploadedLabel(iso: string): string {
  const d = new Date(iso);
  const date = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${date}, ${time}`;
}

const DOC_STEPS: { id: string; title: string; kind: VerificationDocKind }[] = [
  { id: 'vs-1', title: 'Identity Verification', kind: 'government_id' },
  { id: 'vs-2', title: 'Academic Qualifications', kind: 'academic' },
  { id: 'vs-3', title: 'Teaching Credentials', kind: 'teaching_license' },
];

function newestUpload(app: ApiApplication, kind: VerificationDocKind): string | null {
  return app.documents
    .filter((d) => d.kind === kind)
    .map((d) => d.uploaded_at)
    .reduce<string | null>((newest, at) => (newest === null || Date.parse(at) > Date.parse(newest) ? at : newest), null);
}

function reviewItem(app: ApiApplication): VerificationStatusItem {
  const item = { id: 'vs-4', title: 'Review & Approval' };
  switch (app.status) {
    case 'submitted':
      return { ...item, subtitle: 'Our team is reviewing your documents', done: false };
    case 'approved':
      return { ...item, subtitle: app.decided_at ? `Approved • ${uploadedLabel(app.decided_at)}` : 'Approved', done: true };
    case 'declined':
      return { ...item, subtitle: app.decline_reason ? `Declined: ${app.decline_reason}` : 'Declined', done: false };
    default:
      return { ...item, subtitle: 'Pending submission', done: false };
  }
}

function progressOf(app: ApiApplication): string {
  switch (app.status) {
    case 'submitted':
      return 'Under Review';
    case 'approved':
      return 'Approved';
    case 'declined':
      return 'Declined';
    default:
      return app.documents.length > 0 ? 'In Progress' : 'Not Started';
  }
}

function photoOf(url: string | null | undefined, base: string): Avatar {
  if (!url) return undefined;
  return { uri: /^https?:\/\//.test(url) ? url : `${base.replace(/\/+$/, '')}${url}` };
}

export function verificationFromApi(app: ApiApplication, profile: VerificationProfile, base: string = API_URL): VerificationView {
  const docItems = DOC_STEPS.map(({ id, title, kind }) => {
    const at = newestUpload(app, kind);
    return { id, title, subtitle: at ? `Document uploaded • ${uploadedLabel(at)}` : 'Not submitted', done: at !== null };
  });
  return {
    kyc: {
      ...VERIFICATION_COPY,
      avatar: profile.avatar ?? photoOf(app.photo_url, base),
      name: profile.name || app.full_name,
      username: profile.username,
      roleTitle: profile.roleTitle || 'Teacher',
      statusItems: [...docItems, reviewItem(app)],
    },
    uploaded: { id: docItems[0].done, degree: docItems[1].done, teaching: docItems[2].done },
    status: app.status,
    badge: app.status === 'approved' ? 'Verified' : 'Unverified',
    progress: progressOf(app),
    missing: app.missing,
  };
}

/** Why no document can be added now, or null while the teacher may still change their application. */
export function uploadsClosed(status: VerificationView['status']): string | null {
  if (status === 'approved') return 'Maple has approved your documents. Contact support if one needs replacing.';
  if (status === 'submitted') return 'Your documents are with our team, so they can’t be changed until the review is done.';
  return null;
}

const NAMED_MISSING = 3;

/**
 * What Submit for Verification does. Submitting needs the whole application and Maple's terms accepted, which
 * live on the application itself (/teachers/apply), so this page sends the teacher there with what is left.
 */
export function submitStep(view: VerificationView, confirmed: boolean): { message: string; openApplication: boolean } {
  if (view.status === 'submitted') return { message: 'Your documents are with our team for review.', openApplication: false };
  if (view.status === 'approved') return { message: "You're a Verified Educator.", openApplication: false };
  if (!confirmed) return { message: 'Confirm the documents are genuine and yours before you submit.', openApplication: false };
  if (view.missing.length === 0) return { message: "Your documents are ready. Accept Maple's terms to submit them.", openApplication: true };
  const named = view.missing.slice(0, NAMED_MISSING);
  const more = view.missing.length - named.length;
  const list = more > 0 ? `${named.join(', ')} and ${more} more` : named.length > 1 ? `${named.slice(0, -1).join(', ')} and ${named[named.length - 1]}` : named[0];
  return { message: `Before you submit, add ${list}.`, openApplication: true };
}
