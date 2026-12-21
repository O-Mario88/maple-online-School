/**
 * School Profile's data in the approved design's shape (ProfileViews): the page the Go API answers
 * (/api/v1/schools/{school}/profile/) mapped onto what the design draws, and the page's edits mapped back onto the
 * API's form. The sample in src/mock/school-profile.ts has the same shape.
 */
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';

import type { BasicInfo, SectionKey } from './profile';

type ApiPage = components['schemas']['SchoolProfilePage'];
type ApiForm = components['schemas']['SchoolProfileForm'];

/** A picture the page shows: a bundled sample image, or one the API serves. */
export type ProfilePhoto = number | { uri: string };

export interface ProfileHighlight {
  icon: IconName;
  label: string;
}

export interface ProfileAdmissions {
  opens: string;
  deadline: string;
  feeMin: string;
  feeMax: string;
  requirements: readonly string[];
}

export interface ProfileExams {
  centre: boolean;
  boards: readonly string[];
  exams: readonly string[];
  external: boolean;
  /** The board's number for the centre, which the design's sample carries for the seeder. */
  centreNumber?: string;
}

export interface ProfileContact {
  phone: string;
  email: string;
  website: string;
}

export interface SchoolProfileDesign {
  tabs: readonly string[];
  tabIcons: readonly IconName[];
  done: readonly SectionKey[];
  policyAccepted: boolean;
  performanceVerified: boolean;
  basic: BasicInfo;
  options: { types: readonly string[]; ownership: readonly string[]; countries: readonly string[]; districts: readonly string[] };
  academics: { curricula: readonly string[]; levels: readonly string[]; programs: readonly string[]; allPrograms: readonly string[] };
  performance: { exam: string; year: string; passRate: string; source: string; verified: boolean };
  admissions: ProfileAdmissions;
  facilities: readonly string[];
  gallery: readonly ProfilePhoto[];
  exams: ProfileExams;
  contact: ProfileContact;
  preview: { photo?: ProfilePhoto; crest?: ProfilePhoto; highlights: readonly ProfileHighlight[] };
}

/** What the page edits: the state ProfileViews keeps, sent on Save Changes and Publish Updates. */
export interface ProfileState {
  basic: BasicInfo;
  levels: readonly string[];
  programs: readonly string[];
  facilities: readonly string[];
  admissions: ProfileAdmissions;
  exams: ProfileExams;
  contact: ProfileContact;
}

export interface MapPin {
  lat: number;
  lng: number;
}

export const PROFILE_TABS = ['Overview', 'Academics & Programs', 'Performance', 'Admissions', 'Facilities & Gallery', 'Examination Services', 'Contact & Location'] as const;
export const PROFILE_TAB_ICONS: readonly IconName[] = ['home', 'cap', 'chart', 'people', 'image', 'trophy', 'pin'];

/** A verified pass rate at or above this earns the "Strong Performance" highlight. */
export const STRONG_PASS_RATE = 80;

const NO_RESULTS = { exam: 'No results', year: 'none yet', passRate: '—', source: 'no results verified yet', verified: false };

const money = (n: number | null | undefined): string => (n === null || n === undefined ? '' : n.toLocaleString('en-US'));

/** A fee as typed ("1,400,000"), as a whole number of shillings; null when it holds none. */
export function feeOf(typed: string): number | null {
  const digits = typed.replace(/[^\d]/g, '');
  return digits ? Number(digits) : null;
}

/** The highlights the listing earns, in the design's words (two lines each). */
function highlights(p: ApiPage): ProfileHighlight[] {
  const out: ProfileHighlight[] = [];
  if (p.form.levels.length) out.push({ icon: 'cap', label: p.form.levels.join('\n') });
  if (p.stay) out.push({ icon: 'people', label: p.stay.replace(' & ', ' &\n') });
  if (p.performance?.verified && p.performance.pass_rate >= STRONG_PASS_RATE) out.push({ icon: 'trophy', label: 'Strong\nPerformance' });
  if (p.form.facilities.length) out.push({ icon: 'building', label: 'Modern\nFacilities' });
  return out;
}

/** The API's School Profile in the design's shape; pictures are served from base. */
export function profileFromApi(p: ApiPage, base: string): SchoolProfileDesign {
  const f = p.form;
  const photo = (url: string): ProfilePhoto => ({ uri: `${base}${url}` });
  const gallery = p.gallery.map(photo);
  const perf = p.performance;
  const option = (key: string) => p.options[key] ?? [];
  return {
    tabs: PROFILE_TABS,
    tabIcons: PROFILE_TAB_ICONS,
    done: p.done,
    policyAccepted: p.policy_accepted,
    performanceVerified: perf ? perf.verified : true,
    basic: {
      name: f.name,
      type: f.type,
      ownership: f.ownership,
      established: f.established,
      registration: f.registration,
      description: f.description,
      country: f.country,
      district: f.district,
      town: f.town,
      address: f.address,
    },
    options: { types: option('types'), ownership: option('ownership'), countries: option('countries'), districts: option('districts') },
    academics: { curricula: f.curricula, levels: f.levels, programs: f.programs, allPrograms: option('programs') },
    performance: perf ? { exam: perf.exam, year: String(perf.year), passRate: String(perf.pass_rate), source: perf.source, verified: perf.verified } : NO_RESULTS,
    admissions: { opens: f.admissions.opens, deadline: f.admissions.deadline, feeMin: money(f.admissions.fee_min), feeMax: money(f.admissions.fee_max), requirements: f.admissions.requirements },
    facilities: f.facilities,
    gallery,
    exams: p.exam_centre
      ? { centre: p.exam_centre.verified, boards: p.exam_centre.boards, exams: p.exam_centre.exams, external: f.external }
      : { centre: false, boards: [], exams: [], external: f.external },
    contact: f.contact,
    preview: { photo: gallery[0], crest: p.crest_url ? photo(p.crest_url) : undefined, highlights: highlights(p) },
  };
}

/** The page's edits as the API's form; curricula are Maple's, so they go back as the API gave them. */
export function formFromDesign(s: ProfileState, curricula: readonly string[], map: MapPin | null): ApiForm {
  return {
    ...s.basic,
    map,
    curricula: [...curricula],
    levels: [...s.levels],
    programs: [...s.programs],
    facilities: [...s.facilities],
    admissions: {
      opens: s.admissions.opens,
      deadline: s.admissions.deadline,
      fee_min: feeOf(s.admissions.feeMin),
      fee_max: feeOf(s.admissions.feeMax),
      requirements: [...s.admissions.requirements],
    },
    external: s.exams.external,
    contact: { ...s.contact },
  };
}
