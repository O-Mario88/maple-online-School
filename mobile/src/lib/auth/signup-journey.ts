/**
 * How far a visitor gets with signing up, for Maple Command › User Management. It is kept under a random id made for
 * the visit; nothing about who or where the visitor is goes with it, and signing up never waits for it.
 */
import { useEffect, useState } from 'react';

import { api } from '@/lib/api/client';
import type { paths } from '@/lib/api/schema';
import { MOCK_DATA } from '@/lib/mock';

import type { SignUpRole } from './signup';

type Report = paths['/api/v1/signup-journeys/{journey}/']['put']['requestBody']['content']['application/json'];
type Source = NonNullable<Report['source']>;
type Step = NonNullable<Report['step']>;

const SEARCH_ENGINES = /(^|\.)(google|bing|duckduckgo|yahoo|ecosia|yandex|baidu)\./;
const ROLE: Readonly<Record<SignUpRole, NonNullable<Report['role']>>> = { learner: 'student', parent: 'parent', teacher: 'teacher', school: 'institution' };

export interface LinkParams {
  school?: string;
  ref?: string;
}

/** The page's own link says it came from a school or a referral; otherwise the page before it tells. */
export function journeySource({ school, ref }: LinkParams, referrer: string, ownHost: string): Source {
  if (school) return 'school_link';
  if (ref) return 'referral_code';
  const host = hostOf(referrer);
  if (!host || host === ownHost) return 'direct';
  return SEARCH_ENGINES.test(host) ? 'search' : 'other';
}

function hostOf(link: string): string {
  try {
    return new URL(link).hostname;
  } catch {
    return '';
  }
}

export interface FormState {
  role: SignUpRole;
  started: boolean;
  grade: string;
}

export function journeyStep({ role, started, grade }: FormState): Step {
  if (!started) return '';
  if (role === 'parent') return 'claim_code';
  return role === 'learner' && !grade ? 'class_choice' : '';
}

/** A version 4 UUID. It only tells visits apart, so it needs no secure source, which some phones lack. */
export function visitId(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const n = Math.floor(Math.random() * 16);
    return (c === 'x' ? n : (n % 4) + 8).toString(16);
  });
}

/** Reports the visit as the form changes, and answers its id for the account to carry. */
export function useSignupJourney(form: FormState, link: LinkParams): string {
  const [id] = useState(visitId);
  const [source] = useState(() => (typeof document === 'undefined' ? journeySource(link, '', '') : journeySource(link, document.referrer ?? '', document.location?.hostname ?? '')));
  const role = ROLE[form.role];
  const { started } = form;
  const step = journeyStep(form);
  useEffect(() => {
    if (MOCK_DATA) return;
    // A count that doesn't arrive is only a count: the visitor is never told and never held up.
    api.PUT('/api/v1/signup-journeys/{journey}/', { params: { path: { journey: id } }, body: { source, role, started, step } }).catch(() => undefined);
  }, [id, source, role, started, step]);
  return id;
}
