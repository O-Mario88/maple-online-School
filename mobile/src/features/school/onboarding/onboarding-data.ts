/**
 * The onboarding page from the Go API (/api/v1/schools/onboarding/), in the shape the approved design draws: the
 * school's profile and pictures, the curriculum templates with their flags, the plans, and which steps are done.
 * The frame, steps and words are the design's own (onboarding-words).
 */
import type { components } from '@/lib/api/schema';
import type { SchoolAdmin } from '@/mock/portal';

import { CURRICULUM_FLAGS, IMPORT_CHECKS, IMPORT_TABS, ONBOARDING_ART, ONBOARDING_NAV, ONBOARDING_STEPS } from './onboarding-words';

type Page = components['schemas']['SchoolOnboardingPage'];
type ProfileForm = components['schemas']['SchoolOnboardingProfileForm'];
export type Onboarding = SchoolAdmin['onboarding'];
type Profile = Onboarding['profile'];

const STEP_KEYS = ['profile', 'curriculum', 'import', 'plan', 'learners'] as const;

/** A signed picture link the API gave, made absolute; none draws nothing. */
const picture = (url: string | null | undefined, apiUrl: string) => (url ? { uri: url.startsWith('http') ? url : `${apiUrl}${url}` } : null);

export function onboardingFromApi(page: Page, apiUrl: string, me: Onboarding['me']): Onboarding {
  const p = page.profile;
  return {
    me,
    nav: ONBOARDING_NAV,
    steps: ONBOARDING_STEPS,
    profile: {
      name: p.name,
      type: p.type,
      types: [...page.options.types],
      country: p.country,
      countries: [...page.options.countries],
      city: p.city,
      address: p.address,
      motto: p.motto,
      website: p.website,
      examCentreNumber: p.exam_centre_number,
      primary: p.primary,
      secondary: p.secondary,
      crest: picture(p.logo_url, apiUrl),
      banner: picture(p.banner_url, apiUrl),
    },
    curricula: page.curricula.map((c) => ({ key: c.key, name: c.name, body: c.body, flag: CURRICULUM_FLAGS[c.key] ?? null })),
    importTabs: IMPORT_TABS,
    importChecks: IMPORT_CHECKS,
    plans: page.plans.map((plan) => ({
      key: plan.key,
      name: plan.name,
      body: plan.body,
      price: plan.price_ugx,
      learners: plan.learners,
      recommended: plan.recommended,
      features: [...plan.features],
    })),
    art: ONBOARDING_ART,
  };
}

/** The steps the school has finished, by their place in the wizard. */
export function stepsDone(steps: Page['steps']): number[] {
  return STEP_KEYS.flatMap((key, i) => (steps[key] ? [i] : []));
}

/** The step to open on: the first not done, or the last when every one is. */
export function firstOpen(done: readonly number[]): number {
  const open = STEP_KEYS.findIndex((_, i) => !done.includes(i));
  return open === -1 ? STEP_KEYS.length - 1 : open;
}

/** Newly uploaded pictures, by media id; a picture not changed is left as it is. */
export interface NewPictures {
  logo?: string;
  banner?: string;
}

/** Step one as the API takes it; school 0 asks Maple to create the school. */
export function profileBody(p: Profile, school: number | null, pictures: NewPictures): ProfileForm {
  return {
    school: school ?? 0,
    name: p.name,
    type: p.type,
    country: p.country,
    city: p.city,
    address: p.address,
    motto: p.motto,
    website: p.website,
    exam_centre_number: p.examCentreNumber,
    primary: p.primary,
    secondary: p.secondary,
    ...(pictures.logo ? { logo: pictures.logo } : {}),
    ...(pictures.banner ? { banner: pictures.banner } : {}),
  };
}
