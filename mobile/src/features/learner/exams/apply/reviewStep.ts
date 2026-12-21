/**
 * Step 5 of the exam application, Review and submit (Edwin's School Connect mockup 10, approved 19 Dec 2026):
 * everything the earlier steps saved, the fees, and the learner's declaration before the application goes to the
 * registration centre. Submitting makes a preliminary application only; the board registers a candidate after the
 * centre has seen their original documents.
 */
import type { components } from '@/lib/api/schema';
import { formatMoney } from '@/lib/finance/fees';

import type { ApplyStep } from './applySteps';
import { CHOICES, dateLabel } from './candidateStep';
import { type FeeLine, feeLines } from './centreStep';
import { adaptDocumentsStep, type DocumentRow, relationshipLabel } from './documentsStep';
import { CANDIDATE_TYPE, type SubjectsStepInput } from './subjectsStep';

type Schemas = components['schemas'];

export interface ReviewStepInput {
  application: Pick<
    Schemas['ExamApplication'],
    'id' | 'reference' | 'status' | 'learner_name' | 'personal' | 'guardian' | 'guardian_consent' | 'requirement' | 'documents' | 'fees' | 'sitting'
  >;
  centre: Pick<Schemas['ExamApplicationCentre']['centre'], 'name' | 'centre_number' | 'board' | 'country'>;
  subjects: SubjectsStepInput;
}

export interface ReviewFact {
  label: string;
  value: string;
  note?: string;
}

export interface ReviewStepData {
  applicationId: number;
  reference: string;
  editable: boolean;
  /** "Uganda Certificate of Education (UCE) 2027". */
  sitting: string;
  candidate: ReviewFact[];
  subjects: { code: string; name: string }[];
  documents: DocumentRow[];
  guardian: ReviewFact[];
  consent: { granted: boolean; text: string };
  centre: ReviewFact[];
  /** "Lakeview International School, U0421". */
  registrationCentre: string;
  board: string;
  fees: { lines: readonly FeeLine[]; total: string };
  /** What still stops the application going, and the step that mends it. */
  problems: { step: ApplyStep; text: string }[];
}

const NONE = 'Not given yet';

const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v : NONE);
const number = (code: string) => (code ? `Centre No. ${code}` : '');

export function adaptReviewStep({ application: a, centre, subjects }: ReviewStepInput): ReviewStepData {
  const docs = adaptDocumentsStep(a);
  const taken = [...subjects.core, ...subjects.electives].filter((x) => subjects.chosen.includes(x.code));
  const gender = CHOICES.gender.find((g) => g.value === a.personal?.gender)?.label;
  const birth = typeof a.personal?.date_of_birth === 'string' ? dateLabel(a.personal.date_of_birth) : '';
  const granted = a.guardian_consent.status === 'approved';
  const problems: ReviewStepData['problems'] = [
    ...(subjects.problem ? [{ step: 'subjects' as const, text: subjects.problem }] : []),
    ...(docs.missing.length > 0 ? [{ step: 'documents' as const, text: `Send ${docs.missing.join(', ')}.` }] : []),
    ...(granted ? [] : [{ step: 'candidate' as const, text: 'Your parent or guardian still has to give their consent.' }]),
  ];
  return {
    applicationId: a.id,
    reference: a.reference,
    editable: docs.editable,
    sitting: `${subjects.exam_name} (${subjects.exam}) ${subjects.year}`,
    candidate: [
      { label: 'Full name', value: typeof a.personal?.full_name === 'string' && a.personal.full_name ? a.personal.full_name : a.learner_name },
      { label: 'Date of birth', value: birth || NONE },
      { label: 'Gender', value: gender ?? NONE },
      { label: 'Nationality', value: text(a.personal?.nationality) },
      { label: 'Candidate type', value: CANDIDATE_TYPE[subjects.candidate_category] },
      { label: 'Application number', value: a.reference },
    ],
    subjects: taken.map(({ code, name }) => ({ code, name })),
    documents: docs.rows.filter((r) => r.file || r.required),
    guardian: [
      { label: 'Guardian name', value: text(a.guardian?.name) },
      { label: 'Relationship', value: relationshipLabel(a.guardian?.relationship) || NONE },
      { label: 'Phone', value: text(a.guardian?.phone) },
    ],
    consent: { granted, text: granted && a.guardian_consent.at ? `Granted on ${dayLabel(a.guardian_consent.at)}` : docs.guardian.title },
    centre: [
      { label: 'Examination', value: `${centre.country} ${subjects.exam} ${subjects.year}` },
      { label: 'Registration centre', value: centre.board ? `${centre.name} (${centre.board})` : centre.name, note: number(centre.centre_number) },
      { label: 'Sitting centre', value: a.sitting?.name ?? centre.name, note: number(a.sitting?.code ?? centre.centre_number) },
    ],
    registrationCentre: [centre.name, centre.centre_number].filter(Boolean).join(', '),
    board: centre.board,
    fees: { lines: feeLines(a.fees, centre.board), total: formatMoney(a.fees.total_ugx, 'UGX') },
    problems,
  };
}

/** "10 Dec 2026", in the reader's own time zone. */
function dayLabel(iso: string): string {
  const d = new Date(iso);
  return dateLabel(`${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`);
}
