/**
 * The onboarding wizard's own frame and words, as the approved design draws them: its sidebar, the five steps, the
 * import tabs and checks, the curriculum flags and the school illustration. The sample school's data lives in the
 * mock; a real build reads it from the Go API.
 */
import type { NavItem } from '@/mock/portal';

type Photo = number;

/** The wizard's own sidebar. */
export const ONBOARDING_NAV: readonly NavItem[] = [
  { label: 'Dashboard', icon: 'home', href: '/' },
  { label: 'Onboarding', icon: 'scan', href: '/admin/onboarding' },
  { label: 'School Profile', icon: 'people', href: '/admin/settings' },
  { label: 'Classes', icon: 'columns', href: '/admin/rosters' },
  { label: 'Teachers', icon: 'people', href: '/admin/rosters' },
  { label: 'Students', icon: 'people', href: '/admin/rosters' },
  { label: 'Calendar', icon: 'calendar', href: '/admin/timetable' },
  { label: 'Reports', icon: 'chart', href: '/admin/attendance' },
  { label: 'Billing', icon: 'wallet', href: '/admin/subscription' },
  { label: 'Settings', icon: 'settings', href: '/admin/settings' },
];

export const ONBOARDING_STEPS = [
  { title: 'School Profile & Branding', short: 'School Profile & Branding', body: 'Add your school details and customize your profile.' },
  { title: 'Curriculum Template', short: 'Curriculum Template', body: 'Choose and configure your national curriculum.' },
  { title: 'Import Students & Teachers', short: 'Import Students & Teachers', body: 'Use our smart CSV import to add your school roster.' },
  { title: 'Activate Subscription', short: 'Activate Subscription', body: 'Start your plan or claim existing teacher class spaces.' },
  { title: 'Learners’ Plans', short: 'Learners’ Plans', body: 'Each learner has their own plan, paid by their parent from their phone.' },
] as const;

export const IMPORT_TABS = ['Students', 'Teachers', 'Classes (Optional)'] as const;

export const IMPORT_CHECKS = [
  'Include at least: first name, last name, class',
  'Optional: admission number, gender, date of birth',
  'Our system will validate and detect errors',
  'You can review and edit before final import',
] as const;

/** Each curriculum template's flag; Custom has none and draws a document. */
export const CURRICULUM_FLAGS: Readonly<Record<string, Photo>> = {
  uneb: require('@/assets/images/mock/sa-flag-uneb.png') as Photo,
  kcse: require('@/assets/images/mock/sa-flag-kcse.png') as Photo,
  waec: require('@/assets/images/mock/sa-flag-waec.png') as Photo,
  igcse: require('@/assets/images/mock/sa-flag-igcse.png') as Photo,
  ib: require('@/assets/images/mock/sa-flag-ib.png') as Photo,
};

/** The school building on the phone's checklist. */
export const ONBOARDING_ART = require('@/assets/images/mock/sa-school-art.png') as Photo;
