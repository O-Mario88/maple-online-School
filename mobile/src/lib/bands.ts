import { Maple } from '@/constants/maple';

/**
 * Maple's one reading of a result on a topic, an outcome, a question or an assessment, as the Go API's internal/bands
 * has it (Edwin, 2 January 2027). Every page that colours or names a result reads it here. The marks are Maple's own,
 * never NCDC's or UNEB's; a school's pass mark and grades are its own.
 */
export type Band = 'ready' | 'carry_on' | 'practice' | 'reteach' | 'unknown';

export const READY_FROM = 80;
export const CARRY_ON_FROM = 70;
export const PRACTICE_FROM = 50;

/** The band of a percentage; nothing marked is unknown, never nought. */
export function bandOf(percent: number | null | undefined): Band {
  if (percent === null || percent === undefined) return 'unknown';
  if (percent >= READY_FROM) return 'ready';
  if (percent >= CARRY_ON_FROM) return 'carry_on';
  return percent >= PRACTICE_FROM ? 'practice' : 'reteach';
}

export interface BandLook {
  /** What Maple suggests, in words: a colour alone never says it. */
  readonly says: string;
  readonly marks: string;
  readonly ink: string;
  readonly soft: string;
  readonly bar: string;
}

export const BAND_LOOK: Readonly<Record<Band, BandLook>> = {
  ready: { says: 'Ready for harder work', marks: '80% and above', ink: Maple.successText, soft: Maple.successSoft, bar: Maple.successText },
  carry_on: { says: 'Carry on', marks: '70–79%', ink: Maple.blue, soft: Maple.blueSoft, bar: Maple.blue },
  practice: { says: 'More practice', marks: '50–69%', ink: Maple.warningText, soft: Maple.warningSoft, bar: Maple.warning },
  reteach: { says: 'Teach it again', marks: 'Below 50%', ink: Maple.errorText, soft: Maple.errorSoft, bar: Maple.errorText },
  unknown: { says: 'Too few to say', marks: 'Too little marked', ink: Maple.secondary, soft: Maple.blueSoft, bar: Maple.border },
};
