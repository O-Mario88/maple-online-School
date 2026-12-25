/**
 * Sample for the school's physical verification (Edwin's School Connect mockup 17, approved 19 Dec 2026): the eight
 * candidates who come to Lakeview's Examinations Office on one day, the first of them being checked. The mockup's
 * EX-27041 to EX-27048 belong to other pages of the sample, so these are EX-27020 to EX-27027, and its Amina Kato and
 * Peter Kato, who are other people in it, are Aisha Nakato and Peter Kasule here. The seeder
 * (api/cmd/seed-design/examvisits.go) stores them, with the visits on the day it runs. Illustrative.
 */
import type { ExamVisitsInput } from '@/features/school/exams/visits/examVisits';

import { examRegistration } from './exam-registration';

type Visit = ExamVisitsInput['appointments'][number];

const { candidate, centreStep, documentsStep, requirement } = examRegistration;

const TODAY = '2026-12-21';
const DECLARED = 'Declared the information true and correct.';
const MINUTE_MS = 60_000;
const HALF_HOUR = 30;

interface Row {
  id: number;
  name: string;
  gender: 'female' | 'male';
  born: string;
  parent: string;
  relationship: 'mother' | 'father';
  /** East African Time, on the day of the visits. */
  time: string;
  venue: 'U0421' | 'U0422';
}

const rows: readonly Row[] = [
  { id: 27020, name: 'Aisha Nakato', gender: 'female', born: '2010-03-18', parent: 'Salma Nakato', relationship: 'mother', time: '09:00', venue: 'U0422' },
  { id: 27021, name: 'David Okello', gender: 'male', born: '2009-12-04', parent: 'Esther Okello', relationship: 'mother', time: '09:30', venue: 'U0421' },
  { id: 27022, name: 'Grace Namayanja', gender: 'female', born: '2010-06-27', parent: 'Florence Namayanja', relationship: 'mother', time: '10:00', venue: 'U0422' },
  { id: 27023, name: 'Brian Ssemakula', gender: 'male', born: '2010-01-15', parent: 'Moses Ssemakula', relationship: 'father', time: '10:30', venue: 'U0421' },
  { id: 27024, name: 'Leah Nambooze', gender: 'female', born: '2010-08-09', parent: 'Irene Nambooze', relationship: 'mother', time: '11:00', venue: 'U0422' },
  { id: 27025, name: 'Peter Kasule', gender: 'male', born: '2009-10-30', parent: 'Joseph Kasule', relationship: 'father', time: '11:30', venue: 'U0422' },
  { id: 27026, name: 'Fatima Nalubega', gender: 'female', born: '2010-04-12', parent: 'Halima Nalubega', relationship: 'mother', time: '13:00', venue: 'U0421' },
  { id: 27027, name: 'James Muwanguzi', gender: 'male', born: '2010-02-21', parent: 'Daniel Muwanguzi', relationship: 'father', time: '13:30', venue: 'U0421' },
];

/** "S. Nakato", as drawn on the page's 600 by 240 sheet. */
const strokes = [
  [168, 62, 161, 55, 153, 51, 145, 50, 136, 51, 128, 53, 121, 58, 115, 65, 112, 73, 112, 82, 115, 90, 120, 96, 128, 101, 136, 105, 144, 109, 152, 114, 159, 120, 163, 128, 164, 138, 161, 148, 155, 156, 147, 161, 137, 164, 126, 165, 116, 163, 106, 159, 98, 154, 92, 146],
  [184, 158, 187, 160],
  [214, 164, 216, 152, 219, 141, 221, 129, 224, 116, 227, 104, 230, 92, 232, 80, 235, 69, 238, 58, 241, 69, 244, 80, 247, 92, 250, 104, 253, 116, 256, 127, 259, 139, 263, 150, 266, 160, 269, 149, 271, 137, 274, 125, 277, 113, 280, 101, 283, 89, 286, 77, 289, 65, 292, 52],
  [330, 122, 324, 119, 318, 118, 312, 119, 307, 121, 303, 125, 300, 131, 298, 137, 297, 143, 298, 150, 301, 154, 304, 156, 308, 157, 313, 155, 317, 151, 322, 146, 326, 139, 329, 131, 332, 122, 331, 130, 330, 138, 330, 144, 331, 150, 332, 154, 334, 157, 337, 158, 341, 158, 346, 156],
  [346, 156, 351, 147, 356, 136, 361, 125, 365, 114, 368, 103, 370, 91, 371, 81, 371, 71, 370, 62, 366, 64, 363, 69, 360, 78, 358, 89, 356, 102, 355, 117, 354, 132, 353, 147, 352, 162, 354, 153, 356, 145, 360, 138, 364, 132, 368, 127, 372, 123, 375, 121, 379, 121, 382, 122, 382, 126, 381, 130, 378, 132, 375, 134, 372, 136, 368, 137, 364, 138, 361, 138, 358, 138, 362, 140, 366, 143, 370, 146, 374, 150, 377, 153, 381, 156, 386, 157, 390, 158, 396, 156],
  [430, 122, 424, 119, 418, 118, 413, 119, 408, 121, 404, 125, 401, 131, 399, 137, 399, 143, 400, 150, 402, 154, 406, 156, 410, 157, 414, 155, 418, 151, 422, 146, 426, 139, 430, 131, 432, 122, 431, 130, 430, 138, 430, 144, 431, 150, 432, 154, 434, 157, 437, 158, 441, 158, 446, 156],
  [446, 156, 449, 147, 452, 138, 455, 129, 457, 120, 459, 110, 461, 101, 463, 92, 465, 83, 466, 74, 463, 86, 461, 99, 459, 112, 458, 125, 457, 136, 458, 145, 461, 152, 464, 157, 470, 158],
  [442, 102, 484, 96],
  [490, 122, 485, 123, 480, 126, 477, 130, 475, 136, 474, 142, 475, 147, 477, 152, 481, 156, 486, 158, 491, 157, 496, 153, 499, 149, 501, 143, 502, 137, 501, 131, 499, 127, 495, 123, 490, 122, 492, 124, 495, 126, 498, 127, 502, 127, 505, 127, 509, 126, 513, 124, 517, 122, 520, 120],
  [150, 204, 188, 198, 227, 193, 269, 190, 311, 187, 355, 186, 400, 186, 445, 186, 491, 188, 536, 190],
];

const at = (day: string, time: string) => new Date(`${day}T${time}:00+03:00`).toISOString();
const later = (iso: string, minutes: number) => new Date(new Date(iso).getTime() + minutes * MINUTE_MS).toISOString();
const office = { places: 1, location: 'Lakeview International School', office: 'Examinations Office' } as const;

/** What was checked of the first candidate so far, and the file her mother brought from the board, still to be checked. */
const checked = {
  checkedInAt: at(TODAY, '09:02'),
  originals: requirement.documents.filter((d) => d.key !== 'photo').map((d) => d.key),
  identityMatchedAt: at(TODAY, '09:05'),
  signature: { name: rows[0].parent, relationship: 'Mother', strokes, signedAt: at(TODAY, '09:06') },
  evidence: { fileName: 'Registration_Evidence_EX-27020.pdf', size: 968, at: at(TODAY, '09:07') },
};

/** One candidate as the seeder stores them: their details, files, timeline and visit. */
function stored(row: Row, i: number) {
  const started = later(at('2026-12-01', '08:10'), i * 37);
  const slug = row.name.toLowerCase().replace(/\s+/g, '_');
  const startsAt = at(TODAY, row.time);
  return {
    id: row.id,
    slug: 'lakeview',
    status: 'appointment_scheduled',
    sitting: row.venue,
    learner: { name: row.name },
    personal: { full_name: row.name, date_of_birth: row.born, gender: row.gender, nationality: 'Ugandan', id_type: 'national_id', id_number: `C${row.gender === 'male' ? 'M' : 'F'}${row.born.slice(2).replace(/-/g, '')}${row.id}V` },
    academic: candidate.academic,
    guardian: { name: row.parent, relationship: row.relationship, phone: `+256 705 ${String(row.id).slice(1, 4)} ${String(row.id).slice(2)}`, email: `${row.parent.toLowerCase().replace(/\s+/g, '.')}@example.com` },
    consent: { by: row.parent, at: later(started, 20 * 60), requestedAt: later(started, 90) },
    subjects: candidate.subjects,
    documents: candidate.documents.map((d, n) => ({ ...d, fileName: d.fileName.replace('ruth_nakimuli', slug), at: later(started, 60 + n * 4), status: 'accepted' as const, note: '' })),
    events: [
      { from: null, to: 'draft', note: 'Application started.', at: started, by: 'learner' },
      { from: 'draft', to: 'submitted', note: DECLARED, at: later(started, 24 * 60), by: 'learner' },
      { from: 'submitted', to: 'under_review', note: '', at: later(started, 48 * 60), by: 'school' },
      { from: 'under_review', to: 'accepted', note: '', at: later(started, 96 * 60), by: 'school' },
      { from: 'accepted', to: 'appointment_scheduled', note: `Appointment ${TODAY}T${row.time}:00+03:00`, at: later(started, 120 * 60), by: 'learner' },
    ],
    slot: { startsAt, endsAt: later(startsAt, HALF_HOUR), ...office },
    checked: i === 0 ? checked : null,
  };
}

const candidates = rows.map(stored);

/** The same candidate as the API answers the school. */
function visitOf(c: (typeof candidates)[number], i: number): Visit {
  const venue = centreStep.centre.venues.find((v) => v.code === c.sitting);
  const { checked: seen } = c;
  return {
    application: {
      id: c.id,
      reference: `EX-${c.id}`,
      learner: i + 1,
      learner_name: c.learner.name,
      school: centreStep.centre.centre.school,
      school_name: centreStep.centre.centre.name,
      centre_number: centreStep.centre.centre.centre_number,
      sitting: venue ? { ...venue } : null,
      exam: requirement.exam,
      year: requirement.year,
      status: 'appointment_scheduled',
      next_party: 'learner',
      next_action: '',
      official: false,
      draft_step: 'review',
      personal: c.personal,
      academic: c.academic,
      subjects: [...c.subjects],
      guardian: c.guardian,
      guardian_consent: { status: 'approved', by: c.consent.by, at: c.consent.at, requested_at: c.consent.requestedAt },
      school_note: '',
      requirement: { ...documentsStep.requirement, category: requirement.category, registration_closes_on: requirement.closesOn, exams_start_on: requirement.examsStartOn },
      fees: centreStep.application.fees,
      documents: c.documents.map((d, n) => ({ id: c.id * 10 + n, key: d.key, file_name: d.fileName, mime_type: 'image/jpeg', size_bytes: d.size, status: d.status, note: d.note, at: d.at })),
      missing_documents: [],
      appointment: { slot: i + 1, starts_at: c.slot.startsAt, ends_at: c.slot.endsAt, location: c.slot.location, office: c.slot.office, bring: '' },
      submitted_at: c.events[1].at,
      updated_at: c.events[c.events.length - 1].at,
    },
    visit: {
      checked_in_at: seen?.checkedInAt ?? null,
      originals: requirement.documents.filter((d) => d.key !== 'photo').map((d) => ({ key: d.key, label: d.label, seen: seen?.originals.includes(d.key) ?? false })),
      identity_matched_at: seen?.identityMatchedAt ?? null,
      signature: seen ? { name: seen.signature.name, relationship: seen.signature.relationship, strokes: seen.signature.strokes, signed_at: seen.signature.signedAt } : null,
      ready: !!seen,
      evidence: seen
        ? { id: c.id * 10 + 9, key: 'registration_evidence', file_name: seen.evidence.fileName, mime_type: 'application/pdf', size_bytes: seen.evidence.size, status: 'pending', note: '', at: seen.evidence.at }
        : null,
    },
  };
}

const day: ExamVisitsInput = { today: TODAY, day: TODAY, previous_day: null, next_day: '2027-02-17', appointments: candidates.map(visitOf) };

export const examVisits = { candidates, day };
