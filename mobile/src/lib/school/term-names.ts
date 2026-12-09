/**
 * A school term's name as the designed pages write it. The API names a term "Term 3 2026"; the pickers say
 * "Term 3, 2026", and a page's head, beside its Academic Year picker, says just "Term 3".
 */
const TERM_YEAR = /^(Term \d+),? (\d{4})$/;

export const termLabel = (name: string): string => name.replace(TERM_YEAR, '$1, $2');

export const termShort = (name: string): string => name.replace(TERM_YEAR, '$1');
