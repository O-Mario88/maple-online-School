/** The exam application's five steps, in order, as the API keeps them in `draft_step`. */
export const APPLY_STEPS = ['centre', 'candidate', 'subjects', 'documents', 'review'] as const;
export type ApplyStep = (typeof APPLY_STEPS)[number];
