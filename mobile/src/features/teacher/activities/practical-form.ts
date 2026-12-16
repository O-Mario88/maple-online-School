/**
 * A practical's brief as Create Assignment edits it (docs/curriculum-cbc.md §9, part 5c; spec §30): its learning
 * objectives, the preparation, the safety precautions, whether a teacher must watch it done, and another way to do
 * it for a learner who cannot do it as written. The procedure is the activity's steps and the materials its
 * materials. It checks what the API checks, in the API's words; it also names how a teacher saw a practical done.
 */
import type { components } from '@/lib/api/schema';

type BriefInput = components['schemas']['PracticalBriefInput'];
type Brief = components['schemas']['PracticalBrief'];
type EvidenceKind = components['schemas']['ActivityEvidenceKind'];
export type Supervision = Brief['supervision'];
export type VerificationMethod = components['schemas']['PracticalVerificationInput']['method'];

/** What a practical's learners record (§30); photographs and video wait for uploads. */
export const PRACTICAL_EVIDENCE: readonly EvidenceKind[] = ['observations', 'data_calculations', 'analysis', 'conclusion'];

export const SUPERVISION_LABELS: Readonly<Record<Supervision, string>> = {
  supervised: 'A teacher watches it done',
  independent: 'Learners may do it on their own',
};

/** How a teacher saw a practical done. A video is never proof on its own, so it is not one of them. */
export const VERIFICATION_LABELS: Readonly<Record<VerificationMethod, string>> = {
  in_person: 'In person',
  live_lesson: 'In a live lesson',
};
export const VERIFICATION_METHODS = Object.keys(VERIFICATION_LABELS) as VerificationMethod[];

export const MAX_PRACTICAL_OBJECTIVES = 8;

export interface PracticalPart {
  objectives: string[];
  preparation: string;
  safety: string;
  supervision: Supervision;
  alternative: string;
}

export function emptyPractical(): PracticalPart {
  return { objectives: [''], preparation: '', safety: '', supervision: 'supervised', alternative: '' };
}

const objectives = (p: PracticalPart) => p.objectives.map((o) => o.trim()).filter(Boolean);

/** What is wrong with the brief whether or not it is published. */
export function practicalProblems(p: PracticalPart): string[] {
  return objectives(p).length > MAX_PRACTICAL_OBJECTIVES ? [`A practical has at most ${MAX_PRACTICAL_OBJECTIVES} objectives.`] : [];
}

/** What a published practical still lacks from its brief, each in its place in the API's order. */
export function missingFromPractical(p: PracticalPart): { objectives: string | null; safety: string | null } {
  return {
    objectives: objectives(p).length === 0 ? 'Add at least one learning objective.' : null,
    safety: p.safety.trim() ? null : 'Give the safety precautions.',
  };
}

/** What the API reads. Call it once practicalProblems is empty. */
export function toPracticalInput(p: PracticalPart): BriefInput {
  return {
    objectives: objectives(p),
    preparation: p.preparation.trim(),
    safety: p.safety.trim(),
    supervision: p.supervision,
    alternative: p.alternative.trim(),
  };
}

/** A saved brief back in the form. */
export function practicalFromBrief(b: Brief): PracticalPart {
  return {
    objectives: b.objectives.length > 0 ? [...b.objectives] : [''],
    preparation: b.preparation,
    safety: b.safety,
    supervision: b.supervision,
    alternative: b.alternative,
  };
}
