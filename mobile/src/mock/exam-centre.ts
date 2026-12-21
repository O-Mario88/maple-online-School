/**
 * Sample for the school's Exam centre setup (Edwin's School Connect mockup 15, approved 19 Dec 2026): Lakeview, the
 * same verified centre the learners' exam pages use, getting ready for UCE 2027. The mockup's Lakeview College is the
 * School Network's Lakeview International School, and its rooms make the 1,200 places the learners' pages show. The
 * seeder (api/cmd/seed-design/examcentre.go) stores it in the design database. Illustrative.
 */
import type { ExamCentreInput } from '@/features/school/exams/centre/examCentre';

const uploaded = '2026-12-10T08:30:00Z';

export const examCentre: ExamCentreInput = {
  centre: { school: 1, name: 'Lakeview International School', centre_number: 'U0421', district: 'Kampala', country: 'Uganda', verified: true, external: true },
  exams: [
    { code: 'UCE', name: 'Uganda Certificate of Education', board: 'UNEB', years: [2027] },
    { code: 'UACE', name: 'Uganda Advanced Certificate of Education', board: 'UNEB', years: [] },
  ],
  exam: 'UCE',
  year: 2027,
  window: { closes_on: '2027-02-28', starts_on: '2027-05-10', ends_on: '2027-05-28' },
  fees: { board_ugx: 220_000, inspection_ugx: 150_000, annex_ugx: 100_000 },
  offer: { rooms: 30, room_capacity: 40, capacity: 1200, taken: 10, centre_charge_ugx: 20_000, register_by: '2027-02-28', practical_subjects: ['BIO', 'CHE', 'PHY', 'ICT'] },
  venues: [
    { id: 1, code: 'U0421', name: 'Lakeview International School', kind: 'main', hall: 'Assembly Hall', address: 'Plot 18, Lakeview Road, Nakasero, Kampala, Uganda', places: 900, verified: true },
    { id: 2, code: 'U0422', name: 'Lakeview Annex', kind: 'annex', hall: 'Main Hall', address: 'Plot 22, Annex Close, Nakasero, Kampala, Uganda', places: 300, verified: true },
  ],
  documents: [
    { key: 'inspection', label: 'Centre inspection report', required: true, file: { id: 1, file_name: 'Centre inspection report.pdf', mime_type: 'application/pdf', size_bytes: 1005, status: 'accepted', note: '', uploaded_at: uploaded } },
    { key: 'seating', label: 'Seating plan', required: true, file: { id: 2, file_name: 'Seating plan (UCE).pdf', mime_type: 'application/pdf', size_bytes: 993, status: 'accepted', note: '', uploaded_at: uploaded } },
    { key: 'fire', label: 'Fire safety and risk assessment', required: true, file: { id: 3, file_name: 'Fire safety & risk assessment.pdf', mime_type: 'application/pdf', size_bytes: 1012, status: 'accepted', note: '', uploaded_at: uploaded } },
  ],
  visits: [
    { kind: 'inspection', venue: null, starts_at: '2027-01-12T07:00:00Z' },
    { kind: 'annex', venue: 2, starts_at: '2027-01-13T07:00:00Z' },
    { kind: 'meeting', venue: null, starts_at: '2027-01-15T11:00:00Z' },
  ],
  submission: null,
  missing: [],
};
