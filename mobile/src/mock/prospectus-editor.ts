/**
 * Sample for Edit School Prospectus (Edwin's School Connect mockup 18, approved 19 Dec 2026): Lakeview, whose profile
 * the learners' pages show, so what the school edits is what they read. Its mockup's Maple Online School with KCSE
 * results is Lakeview with UCE's here. The seeder (api/cmd/seed-design/prospectus.go) stores it. Illustrative.
 */
import type { ProspectusEditorInput } from '@/features/school/prospectus/prospectusEditor';

import { examRegistration } from './exam-registration';
import { schoolNetwork } from './school-network';
import { schoolProspectus } from './school-prospectus';

type Content = ProspectusEditorInput['content'];

const { lakeview } = schoolProspectus;
const profile = examRegistration.profiles.lakeview;
const card = schoolNetwork.schools.find((x) => x.id === 'lakeview');
const years = profile.results?.years ?? [];

const content: Content = {
  name: profile.name,
  tagline: lakeview.tagline,
  about: card?.blurb ?? '',
  cover: 'asset:cover',
  cover_url: profile.cover,
  students: card?.learners ?? 0,
  staff: lakeview.teachers,
  projects: profile.projects.map((p) => ({ title: p.title, area: p.area, class_label: p.class_label, photo: `asset:${p.title}`, photo_url: p.photo, published: true })),
  resources: profile.resources.map((r) => ({ ...r, media: r.file_name })),
  facilities: profile.campus.map((c) => ({ title: c.title, photo: `asset:${c.title}`, photo_url: c.photo, available: c.available })),
  sports: [...lakeview.sports],
  clubs: [...lakeview.clubs],
};

export const prospectusEditor: ProspectusEditorInput = {
  school: profile.school,
  listed: true,
  revision: 0,
  content,
  levels: [...profile.levels],
  established: card?.est ?? null,
  results: years
    .map((y, i) => ({
      exam: 'UCE',
      level: 'O-Level',
      year: y.year,
      pass_rate: y.rate,
      candidates: y.candidates,
      mean_grade: lakeview.grades[i].meanGrade ?? '',
      transition_pct: lakeview.grades[i].transitionPct ?? null,
      status: 'verified' as const,
      note: '',
      evidence: { name: `UCE_${y.year}.pdf`, url: '' },
    }))
    .reverse(),
  exams: [
    { code: 'PLE', name: 'Primary Leaving Examination', level: 'Primary' },
    { code: 'UCE', name: 'Uganda Certificate of Education', level: 'O-Level' },
    { code: 'UACE', name: 'Uganda Advanced Certificate of Education', level: 'A-Level' },
  ],
  submission: null,
  changed: false,
  missing: [],
  preview: profile,
};
